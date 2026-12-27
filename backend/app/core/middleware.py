import logging
import re
import time
import uuid
from urllib.parse import urlsplit

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from app.core.config import Settings
from app.core.errors import _current_request_id, _error_response
from app.core.logging import request_id_ctx, user_id_ctx
from app.core.security import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    get_current_user_id_for_logging,
)

logger = logging.getLogger("app.http")

SAFE_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _normalize_origin(raw: str) -> str | None:
    raw = raw.strip()
    if not raw or raw.lower() == "null":
        return None
    parts = urlsplit(raw)
    if not parts.scheme or not parts.netloc:
        return None
    return f"{parts.scheme.lower()}://{parts.netloc.lower()}"


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attaches a request ID and logs structured HTTP completion metadata."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        incoming_id = request.headers.get("X-Request-ID", "").strip()
        request_id = (
            incoming_id if SAFE_REQUEST_ID_PATTERN.match(incoming_id) else str(uuid.uuid4())
        )
        request.state.request_id = request_id

        rid_token = request_id_ctx.set(request_id)
        uid_token = user_id_ctx.set(get_current_user_id_for_logging(request))
        start = time.perf_counter()
        status_code = 500

        try:
            response = await call_next(request)
            status_code = response.status_code
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            resolved_uid = getattr(request.state, "user_id", None)
            if resolved_uid is not None:
                user_id_ctx.set(str(resolved_uid))
            logger.info(
                "HTTP request completed",
                extra={
                    "extra_fields": {
                        "method": request.method,
                        "path": request.url.path,
                        "status_code": status_code,
                        "duration_ms": duration_ms,
                    }
                },
            )
            request_id_ctx.reset(rid_token)
            user_id_ctx.reset(uid_token)

        response.headers["X-Request-ID"] = request_id
        return response


class CSRFProtectionMiddleware(BaseHTTPMiddleware):
    """Enforces Origin/Referer verification and JSON content-type on state-changing requests."""

    def __init__(self, app: object, *, settings: Settings) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self._api_prefix = settings.api_v1_prefix.rstrip("/")
        self._trusted_origins: set[str] = set()
        for candidate in [*settings.allowed_origins, settings.frontend_public_url]:
            normalized = _normalize_origin(candidate)
            if normalized:
                self._trusted_origins.add(normalized)

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method.upper() not in UNSAFE_METHODS:
            return await call_next(request)
        if not request.url.path.startswith(self._api_prefix):
            return await call_next(request)

        request_id = _current_request_id(request)
        trusted = set(self._trusted_origins)
        host = request.headers.get("Host")
        if host:
            trusted.add(f"{request.url.scheme.lower()}://{host.lower()}")

        origin_header = request.headers.get("Origin")
        referer_header = request.headers.get("Referer")

        if origin_header is not None:
            normalized = _normalize_origin(origin_header)
            if not normalized or normalized not in trusted:
                return _error_response(
                    status_code=403,
                    code="csrf_origin_mismatch",
                    message="Request origin is not permitted for state-changing actions.",
                    request_id=request_id,
                )
        elif referer_header is not None:
            normalized = _normalize_origin(referer_header)
            if not normalized or normalized not in trusted:
                return _error_response(
                    status_code=403,
                    code="csrf_origin_mismatch",
                    message="Request referer is not permitted for state-changing actions.",
                    request_id=request_id,
                )
        elif ACCESS_COOKIE_NAME in request.cookies or REFRESH_COOKIE_NAME in request.cookies:
            return _error_response(
                status_code=403,
                code="csrf_origin_required",
                message="Origin or Referer header is required for cookie-authenticated requests.",
                request_id=request_id,
            )

        content_type = request.headers.get("Content-Type", "").strip().lower()
        content_length = request.headers.get("Content-Length", "").strip()
        has_body = content_length.isdigit() and int(content_length) > 0
        is_multipart_upload_path = request.url.path in {
            f"{self._api_prefix}/profiles/me/avatar",
            f"{self._api_prefix}/portfolio/images",
            f"{self._api_prefix}/projects/cover",
        }
        if is_multipart_upload_path and content_type.startswith("multipart/form-data"):
            return await call_next(request)

        if content_type and not content_type.startswith("application/json"):
            return _error_response(
                status_code=415,
                code="unsupported_media_type",
                message="JSON Content-Type (application/json) is required.",
                request_id=request_id,
            )
        if has_body and not content_type.startswith("application/json"):
            return _error_response(
                status_code=415,
                code="unsupported_media_type",
                message="JSON Content-Type (application/json) is required.",
                request_id=request_id,
            )

        return await call_next(request)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Adds defensive HTTP security headers to all API responses."""

    def __init__(self, app: object, *, settings: Settings) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self._is_https_env = settings.environment in {"staging", "production"}
        prefix = settings.api_v1_prefix.rstrip("/")
        self._docs_paths = frozenset(
            {f"{prefix}/docs", f"{prefix}/redoc", f"{prefix}/openapi.json"}
        )

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        if request.url.path not in self._docs_paths:
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'none'; frame-ancestors 'none'",
            )
        if self._is_https_env:
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Adds defensive HTTP security headers to all API responses."""

    def __init__(self, app: object, *, settings: Settings) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self._is_https_env = settings.environment in {"staging", "production"}
        prefix = settings.api_v1_prefix.rstrip("/")
        self._docs_paths = frozenset({f"{prefix}/docs", f"{prefix}/redoc", f"{prefix}/openapi.json"})

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        if request.url.path not in self._docs_paths:
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'none'; frame-ancestors 'none'",
            )
        if self._is_https_env:
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response
