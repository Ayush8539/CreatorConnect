import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import request_id_ctx

logger = logging.getLogger(__name__)


class ErrorDetail(BaseModel):
    """Field-level validation error detail."""

    field: str | None = None
    message: str


class ErrorBody(BaseModel):
    """Standardized error payload matching docs/api-conventions.md."""

    code: str
    message: str
    details: list[ErrorDetail] | None = None
    request_id: str


class ErrorEnvelope(BaseModel):
    """Top-level JSON error wrapper."""

    error: ErrorBody


class AppError(Exception):
    """Domain/application error carrying HTTP status, machine code, and safe message."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: list[ErrorDetail] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details
        self.headers = headers


def _current_request_id(request: Request) -> str:
    rid = getattr(request.state, "request_id", None)
    if isinstance(rid, str) and rid:
        return rid
    return request_id_ctx.get()


def _error_response(
    status_code: int,
    code: str,
    message: str,
    request_id: str,
    details: list[ErrorDetail] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    envelope = ErrorEnvelope(
        error=ErrorBody(
            code=code,
            message=message,
            details=details,
            request_id=request_id,
        )
    )
    response_headers = {"X-Request-ID": request_id, **(headers or {})}
    return JSONResponse(
        status_code=status_code,
        content=envelope.model_dump(exclude_none=True),
        headers=response_headers,
    )


def _status_code_to_machine_code(status_code: int) -> str:
    mapping = {
        400: "bad_request",
        401: "unauthorized",
        403: "forbidden",
        404: "not_found",
        405: "method_not_allowed",
        409: "conflict",
        422: "validation_error",
        429: "rate_limited",
        503: "service_unavailable",
    }
    return mapping.get(status_code, "http_error")


def register_exception_handlers(app: FastAPI) -> None:
    """Attach consistent Phase 0 error envelope handlers to FastAPI."""

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return _error_response(
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            request_id=_current_request_id(request),
            details=exc.details,
            headers=exc.headers,
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request could not be completed."
        return _error_response(
            status_code=exc.status_code,
            code=_status_code_to_machine_code(exc.status_code),
            message=detail,
            request_id=_current_request_id(request),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details: list[ErrorDetail] = []
        for err in exc.errors():
            loc_parts = [str(part) for part in err.get("loc", []) if part != "body"]
            field_name = ".".join(loc_parts) if loc_parts else None
            details.append(
                ErrorDetail(
                    field=field_name,
                    message=str(err.get("msg", "Invalid value.")),
                )
            )
        return _error_response(
            status_code=422,
            code="validation_error",
            message="One or more fields failed validation.",
            request_id=_current_request_id(request),
            details=details,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        request_id = _current_request_id(request)
        logger.exception(
            "Unhandled server exception",
            extra={"extra_fields": {"path": request.url.path, "method": request.method}},
            exc_info=exc,
        )
        return _error_response(
            status_code=500,
            code="internal_server_error",
            message="An unexpected error occurred.",
            request_id=request_id,
        )
