import sentry_sdk
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import (
    CSRFProtectionMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.routers.auth import router as auth_router
from app.routers.discovery import bookmarks_router, dashboard_router
from app.routers.health import router as health_router
from app.routers.moderation import admin_router, reports_router, reviews_router
from app.routers.notifications import router as notifications_router
from app.routers.profiles import (
    media_router,
    people_router,
    portfolio_router,
    profiles_router,
    skills_router,
)
from app.routers.projects import router as projects_router
from app.routers.recruitment import (
    applications_router,
    invitations_router,
    project_recruitment_router,
)
from app.routers.workspace import router as workspace_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Application factory validating configuration and wiring middleware and routes."""
    resolved_settings = settings or get_settings()

    configure_logging(resolved_settings.log_level)

    if resolved_settings.sentry_dsn:
        sentry_sdk.init(
            dsn=resolved_settings.sentry_dsn,
            environment=resolved_settings.environment,
            traces_sample_rate=0.1,
            send_default_pii=False,
        )

    app = FastAPI(
        title=f"{resolved_settings.app_name} API",
        version="0.1.0",
        openapi_url=f"{resolved_settings.api_v1_prefix}/openapi.json",
        docs_url=f"{resolved_settings.api_v1_prefix}/docs",
        redoc_url=f"{resolved_settings.api_v1_prefix}/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Request-ID"],
    )
    app.add_middleware(CSRFProtectionMiddleware, settings=resolved_settings)
    app.add_middleware(SecurityHeadersMiddleware, settings=resolved_settings)
    app.add_middleware(RequestContextMiddleware)

    register_exception_handlers(app)

    app.include_router(health_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(auth_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(profiles_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(skills_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(portfolio_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(people_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(media_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(projects_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(project_recruitment_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(applications_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(invitations_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(workspace_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(notifications_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(reviews_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(reports_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(admin_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(bookmarks_router, prefix=resolved_settings.api_v1_prefix)
    app.include_router(dashboard_router, prefix=resolved_settings.api_v1_prefix)

    return app
