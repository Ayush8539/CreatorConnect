from typing import Literal

from pydantic import BaseModel


class LivenessResponse(BaseModel):
    """Process liveness payload."""

    status: Literal["ok"]


class ReadinessResponse(BaseModel):
    """Dependency readiness payload."""

    status: Literal["ok"]
    database: Literal["ok"]
