from collections.abc import Callable

from app.core.database import check_database_health
from app.core.errors import AppError
from app.schemas.health import LivenessResponse, ReadinessResponse


def get_liveness_status() -> LivenessResponse:
    """Confirm the API process is running."""
    return LivenessResponse(status="ok")


def get_readiness_status(
    db_probe: Callable[[], bool] = check_database_health,
) -> ReadinessResponse:
    """Verify required backing services (PostgreSQL) are reachable."""
    if not db_probe():
        raise AppError(
            status_code=503,
            code="service_unavailable",
            message="Database connection check failed.",
        )
    return ReadinessResponse(status="ok", database="ok")
