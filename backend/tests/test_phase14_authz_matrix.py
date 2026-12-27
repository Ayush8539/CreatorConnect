from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

ORIGIN = "http://localhost:5173"
SAMPLE_ID = str(uuid.uuid4())

ANONYMOUS_PROTECTED_ENDPOINTS: list[tuple[str, str]] = [
    ("GET", "/api/v1/auth/me"),
    ("GET", "/api/v1/auth/sessions"),
    ("GET", "/api/v1/profiles/me"),
    ("PUT", "/api/v1/profiles/me"),
    ("GET", "/api/v1/dashboard"),
    ("GET", "/api/v1/bookmarks"),
    ("POST", f"/api/v1/projects/{SAMPLE_ID}/bookmark"),
    ("GET", "/api/v1/projects/mine"),
    ("POST", "/api/v1/projects"),
    ("PUT", f"/api/v1/projects/{SAMPLE_ID}"),
    ("GET", "/api/v1/applications/mine"),
    ("GET", "/api/v1/invitations/mine"),
    ("POST", f"/api/v1/invitations/{SAMPLE_ID}/accept"),
    ("GET", f"/api/v1/workspace/{SAMPLE_ID}/overview"),
    ("GET", f"/api/v1/workspace/{SAMPLE_ID}/tasks"),
    ("POST", f"/api/v1/workspace/{SAMPLE_ID}/tasks"),
    ("GET", f"/api/v1/workspace/{SAMPLE_ID}/milestones"),
    ("GET", f"/api/v1/workspace/{SAMPLE_ID}/discussions"),
    ("GET", "/api/v1/notifications"),
    ("GET", "/api/v1/notifications/unread-count"),
    ("GET", "/api/v1/notifications/preferences"),
    ("GET", "/api/v1/admin/overview"),
    ("GET", "/api/v1/admin/reports"),
    ("GET", "/api/v1/admin/audit-logs"),
]


@pytest.mark.parametrize(("method", "path"), ANONYMOUS_PROTECTED_ENDPOINTS)
def test_anonymous_requests_rejected_with_standard_401_envelope(
    client: TestClient,
    method: str,
    path: str,
) -> None:
    headers = {"Origin": ORIGIN} if method != "GET" else {}
    if method in {"POST", "PUT", "PATCH"}:
        headers["Content-Type"] = "application/json"

    response = client.request(method, path, headers=headers, json={} if method != "GET" else None)

    assert response.status_code == 401, f"{method} {path} returned {response.status_code}"
    payload = response.json()
    assert "error" in payload
    assert payload["error"]["code"] == "unauthorized"
    assert isinstance(payload["error"]["request_id"], str)
    assert payload["error"]["request_id"]


def test_cross_origin_unsafe_request_blocked_by_csrf_middleware(client: TestClient) -> None:
    response = client.post(
        "/api/v1/projects",
        headers={"Origin": "https://evil.example", "Content-Type": "application/json"},
        json={"title": "Blocked"},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_origin_mismatch"
