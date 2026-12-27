import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://creatorconnect:creatorconnect_dev_password@localhost:5432/creatorconnect",
)
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-minimum-16-chars")

from app.core.config import Settings, get_settings
from app.factory import create_app


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:creatorconnect_dev_password@localhost:5432/creatorconnect",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        allowed_origins=["http://localhost:5173"],
    )


@pytest.fixture
def client(test_settings: Settings) -> Generator[TestClient, None, None]:
    get_settings.cache_clear()
    app = create_app(settings=test_settings)
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    get_settings.cache_clear()
