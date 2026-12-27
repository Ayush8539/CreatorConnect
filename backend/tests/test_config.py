import pytest
from app.core.config import Settings
from pydantic import ValidationError


def test_settings_refuses_missing_jwt_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/db")

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_settings_refuses_missing_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("JWT_SECRET_KEY", "a-valid-secret-key-at-least-16-chars")

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_settings_enforces_production_hardening() -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            database_url="postgresql+psycopg://user:pass@localhost:5432/db",
            jwt_secret_key="short-secret-key",
            cookie_secure=True,
        )

    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            database_url="postgresql+psycopg://user:pass@localhost:5432/db",
            jwt_secret_key="strong-random-production-secret-key-32-chars-plus",
            cookie_secure=False,
        )


def test_settings_parses_comma_separated_origins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "local")
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/db")
    monkeypatch.setenv("JWT_SECRET_KEY", "local-secret-key-at-least-16-chars")
    monkeypatch.setenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173, https://staging.creatorconnect.dev",
    )
    settings = Settings(_env_file=None)
    assert settings.allowed_origins == [
        "http://localhost:5173",
        "https://staging.creatorconnect.dev",
    ]


def test_settings_normalizes_render_postgres_urls(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", "local-secret-key-at-least-16-chars")
    for raw, expected in (
        ("postgres://u:p@db.render.com/app", "postgresql+psycopg://u:p@db.render.com/app"),
        ("postgresql://u:p@db.render.com/app", "postgresql+psycopg://u:p@db.render.com/app"),
        ("postgresql+psycopg://u:p@db/app", "postgresql+psycopg://u:p@db/app"),
    ):
        monkeypatch.setenv("DATABASE_URL", raw)
        assert Settings(_env_file=None).database_url == expected
