import json
import logging
import uuid

from app.core.config import Settings
from app.core.database import check_database_health
from app.core.logging import JsonLogFormatter, request_id_ctx, user_id_ctx
from app.factory import create_app
from app.routers.health import get_db_probe
from fastapi.testclient import TestClient
from pydantic import BaseModel


def test_liveness_returns_ok_and_request_id(client: TestClient) -> None:
    response = client.get("/api/v1/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    request_id = response.headers.get("X-Request-ID")
    assert request_id is not None
    uuid.UUID(request_id)


def test_preserves_safe_request_id_and_replaces_unsafe_id(client: TestClient) -> None:
    ok_response = client.get("/api/v1/health/live", headers={"X-Request-ID": "trace-abc_123"})
    assert ok_response.headers["X-Request-ID"] == "trace-abc_123"

    unsafe_response = client.get(
        "/api/v1/health/live", headers={"X-Request-ID": "bad id with spaces"}
    )
    generated = unsafe_response.headers["X-Request-ID"]
    assert generated != "bad id with spaces"
    uuid.UUID(generated)


def test_readiness_returns_ok_when_database_healthy(test_settings: Settings) -> None:
    app = create_app(settings=test_settings)
    app.dependency_overrides[get_db_probe] = lambda: lambda: True

    with TestClient(app) as test_client:
        response = test_client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_readiness_returns_standard_503_when_database_unavailable(
    test_settings: Settings,
) -> None:
    app = create_app(settings=test_settings)
    app.dependency_overrides[get_db_probe] = lambda: lambda: False

    with TestClient(app) as test_client:
        response = test_client.get(
            "/api/v1/health/ready", headers={"X-Request-ID": "req-db-down-1"}
        )

    assert response.status_code == 503
    payload = response.json()
    assert payload == {
        "error": {
            "code": "service_unavailable",
            "message": "Database connection check failed.",
            "request_id": "req-db-down-1",
        }
    }
    assert response.headers["X-Request-ID"] == "req-db-down-1"


def test_not_found_returns_standard_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "not_found"
    assert body["error"]["request_id"] == response.headers["X-Request-ID"]


def test_validation_and_unhandled_errors_follow_envelope(test_settings: Settings) -> None:
    class SamplePayload(BaseModel):
        count: int

    app = create_app(settings=test_settings)

    @app.post("/api/v1/_test-validate")
    def validate_endpoint(payload: SamplePayload) -> dict[str, int]:
        return {"count": payload.count}

    @app.get("/api/v1/_test-crash")
    def crash_endpoint() -> None:
        raise RuntimeError("sensitive internal detail")

    with TestClient(app, raise_server_exceptions=False) as test_client:
        val_resp = test_client.post("/api/v1/_test-validate", json={"count": "not-an-int"})
        assert val_resp.status_code == 422
        val_body = val_resp.json()
        assert val_body["error"]["code"] == "validation_error"
        assert val_body["error"]["details"][0]["field"] == "count"

        err_resp = test_client.get("/api/v1/_test-crash")
        assert err_resp.status_code == 500
        err_body = err_resp.json()
        assert err_body["error"]["code"] == "internal_server_error"
        assert "sensitive internal detail" not in json.dumps(err_body)


def test_json_log_formatter_includes_request_and_user_ids() -> None:
    formatter = JsonLogFormatter()
    rid_token = request_id_ctx.set("req-log-123")
    uid_token = user_id_ctx.set("user-456")
    try:
        record = logging.LogRecord(
            name="app.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="Test log entry",
            args=(),
            exc_info=None,
        )
        parsed = json.loads(formatter.format(record))
    finally:
        request_id_ctx.reset(rid_token)
        user_id_ctx.reset(uid_token)

    assert parsed["level"] == "INFO"
    assert parsed["message"] == "Test log entry"
    assert parsed["request_id"] == "req-log-123"
    assert parsed["user_id"] == "user-456"
    assert "timestamp" in parsed


def test_check_database_health_returns_false_on_invalid_url() -> None:
    bad_url = "postgresql+psycopg://invalid:invalid@127.0.0.1:59999/missing?connect_timeout=1"
    assert check_database_health(bad_url) is False
