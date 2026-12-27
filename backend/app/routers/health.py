from collections.abc import Callable

from fastapi import APIRouter, Depends

from app.core.database import check_database_health
from app.schemas.health import LivenessResponse, ReadinessResponse
from app.services.health import get_liveness_status, get_readiness_status

router = APIRouter(prefix="/health", tags=["health"])


def get_db_probe() -> Callable[[], bool]:
    """Dependency returning the database readiness probe."""
    return check_database_health


@router.get("/live", response_model=LivenessResponse)
def liveness() -> LivenessResponse:
    """Liveness probe: confirms the web process is running."""
    return get_liveness_status()


@router.get("/ready", response_model=ReadinessResponse)
def readiness(
    db_probe: Callable[[], bool] = Depends(get_db_probe),
) -> ReadinessResponse:
    """Readiness probe: confirms PostgreSQL connectivity."""
    return get_readiness_status(db_probe=db_probe)
