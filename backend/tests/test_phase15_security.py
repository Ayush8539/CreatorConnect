from __future__ import annotations

from app.core.config import Settings
from app.factory import create_app
from fastapi.testclient import TestClient


def test_security_headers_present_on_api_responses_in_local(client: TestClient) -> None:
    response = client.get("/api/v1/health/live")
    assert response.status_code == 200
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert response.headers["Permissions-Policy"] == "camera=(), microphone=(), geolocation=()"
    assert (
        response.headers["Content-Security-Policy"] == "default-src 'none'; frame-ancestors 'none'"
    )
    assert "Strict-Transport-Security" not in response.headers


def test_docs_route_omits_restrictive_api_csp(client: TestClient) -> None:
    response = client.get("/api/v1/docs")
    assert response.status_code == 200
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert "Content-Security-Policy" not in response.headers


def test_hsts_enabled_in_production_environment() -> None:
    prod_settings = Settings(
        _env_file=None,
        environment="production",
        database_url="postgresql+psycopg://u:p@db.example:5432/app",
        jwt_secret_key="a-very-strong-random-production-secret-key-at-least-32-chars",
        cookie_secure=True,
        allowed_origins=["https://creatorconnect.example"],
        frontend_public_url="https://creatorconnect.example",
    )
    app = create_app(settings=prod_settings)
    with TestClient(app) as prod_client:
        response = prod_client.get("/api/v1/health/live")
    assert response.status_code == 200
    assert response.headers["Strict-Transport-Security"] == "max-age=31536000; includeSubDomains"
