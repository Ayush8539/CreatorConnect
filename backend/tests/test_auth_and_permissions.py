from __future__ import annotations

import uuid
from collections.abc import Generator, Iterable
from datetime import UTC, datetime, timedelta
from operator import attrgetter
from typing import Any

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import (
    get_current_user,
    get_db,
    get_verified_user,
    get_viewable_project,
    require_admin,
    require_project_member,
    require_project_owner,
)
from app.core.errors import AppError
from app.core.rate_limit import auth_rate_limiter
from app.core.security import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    create_access_token,
    decode_access_token,
    hash_password,
    summarize_user_agent,
    validate_password_strength,
    verify_password,
)
from app.factory import create_app
from app.models.identity import (
    AuditLog,
    EmailVerificationToken,
    PasswordResetToken,
    User,
)
from app.models.identity import (
    Session as RefreshSession,
)
from app.models.profile import Profile
from app.models.project import Project
from app.models.recruitment import Membership
from app.services import email as email_service
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.sql import operators
from sqlalchemy.sql.elements import (
    BinaryExpression,
    BindParameter,
    ColumnElement,
    False_,
    Null,
    True_,
    UnaryExpression,
)
from sqlalchemy.sql.functions import FunctionElement

ORIGIN = "http://localhost:5173"


class _ScalarResult:
    def __init__(self, values: list[Any]) -> None:
        self._values = values

    def all(self) -> list[Any]:
        return list(self._values)


class InMemoryRelationalSession:
    """Faithful in-memory ORM session evaluator covering auth and authorization queries."""

    def __init__(self) -> None:
        self.tables: dict[type[Any], list[Any]] = {
            User: [],
            Profile: [],
            RefreshSession: [],
            EmailVerificationToken: [],
            PasswordResetToken: [],
            AuditLog: [],
            Project: [],
            Membership: [],
        }

    def add(self, obj: Any) -> None:
        model_cls = type(obj)
        now = datetime.now(UTC)
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        if hasattr(obj, "created_at") and getattr(obj, "created_at", None) is None:
            obj.created_at = now
        if hasattr(obj, "updated_at") and getattr(obj, "updated_at", None) is None:
            obj.updated_at = now
        if hasattr(obj, "interests") and getattr(obj, "interests", None) is None:
            obj.interests = []
        if hasattr(obj, "links") and getattr(obj, "links", None) is None:
            obj.links = {}
        if hasattr(obj, "metadata_json") and getattr(obj, "metadata_json", None) is None:
            obj.metadata_json = {}
        self.tables.setdefault(model_cls, []).append(obj)

    def flush(self) -> None:
        return None

    def commit(self) -> None:
        now = datetime.now(UTC)
        for rows in self.tables.values():
            for row in rows:
                if hasattr(row, "updated_at") and getattr(row, "updated_at", None) is None:
                    row.updated_at = now

    def refresh(self, _obj: Any) -> None:
        return None

    def close(self) -> None:
        return None

    @staticmethod
    def _resolve_operand(row: Any, expr: Any) -> Any:
        if isinstance(expr, BindParameter):
            return expr.effective_value
        if isinstance(expr, Null):
            return None
        if isinstance(expr, True_):
            return True
        if isinstance(expr, False_):
            return False
        if isinstance(expr, FunctionElement) and expr.name.lower() == "lower":
            inner = next(iter(expr.clauses))
            val = InMemoryRelationalSession._resolve_operand(row, inner)
            return str(val).lower() if val is not None else None
        key = getattr(expr, "key", None) or getattr(expr, "name", None)
        if key == "metadata":
            key = "metadata_json"
        if isinstance(key, str) and hasattr(row, key):
            return getattr(row, key)
        return expr

    @staticmethod
    def _matches(row: Any, criteria: Iterable[ColumnElement[Any]]) -> bool:
        for expr in criteria:
            if not isinstance(expr, BinaryExpression):
                raise TypeError(f"Unsupported SQL expression in test session: {expr!r}")
            left = InMemoryRelationalSession._resolve_operand(row, expr.left)
            right = InMemoryRelationalSession._resolve_operand(row, expr.right)
            op = expr.operator
            if op is operators.eq:
                if left != right:
                    return False
            elif op is operators.ne:
                if left == right:
                    return False
            elif op is operators.is_:
                if left is not right:
                    return False
            elif op is operators.is_not:
                if left is right:
                    return False
            elif op is operators.gt:
                if left is None or not (left > right):
                    return False
            elif op is operators.not_in_op:
                if left in (right or ()):
                    return False
            else:
                raise TypeError(f"Unsupported operator in test session: {op!r}")
        return True

    def _query_rows(self, stmt: Any) -> tuple[list[Any], Any]:
        col_descs = stmt.column_descriptions
        entity = col_descs[0]["entity"]
        rows = list(self.tables.get(entity, []))
        matched = [r for r in rows if self._matches(r, stmt._where_criteria)]

        if getattr(stmt, "_order_by_clauses", None):
            for clause in reversed(stmt._order_by_clauses):
                desc = isinstance(clause, UnaryExpression) and clause.modifier is operators.desc_op
                target = clause.element if isinstance(clause, UnaryExpression) else clause
                attr = str(getattr(target, "key", None) or getattr(target, "name", ""))
                matched.sort(key=attrgetter(attr), reverse=desc)

        return matched, col_descs[0]

    def scalar(self, stmt: Any) -> Any:
        rows, desc = self._query_rows(stmt)
        if not rows:
            return None
        row = rows[0]
        expr = desc["expr"]
        if isinstance(expr, type):
            return row
        attr = getattr(expr, "key", None) or getattr(expr, "name", None)
        return getattr(row, str(attr))

    def scalars(self, stmt: Any) -> _ScalarResult:
        rows, _desc = self._query_rows(stmt)
        return _ScalarResult(rows)

    def execute(self, stmt: Any) -> None:
        table = stmt.table
        model_cls = next(
            (cls for cls in self.tables if cls.__table__.name == table.name),
            None,
        )
        if model_cls is None:
            return
        values = {
            (col.key if hasattr(col, "key") else str(col)): (
                val.effective_value if isinstance(val, BindParameter) else val
            )
            for col, val in stmt._values.items()
        }
        now = datetime.now(UTC)
        for row in self.tables[model_cls]:
            if self._matches(row, stmt._where_criteria):
                for key, val in values.items():
                    setattr(row, key, val)
                if hasattr(row, "updated_at"):
                    row.updated_at = now


@pytest.fixture
def fake_db() -> InMemoryRelationalSession:
    return InMemoryRelationalSession()


@pytest.fixture
def captured_emails(monkeypatch: pytest.MonkeyPatch) -> list[email_service.EmailPayload]:
    outbox: list[email_service.EmailPayload] = []
    original_send = email_service.send_email

    def _spy(payload: email_service.EmailPayload, settings: Settings) -> None:
        outbox.append(payload)
        original_send(payload, settings)

    monkeypatch.setattr("app.services.auth.send_verification_email", _wrap_verify(outbox, _spy))
    monkeypatch.setattr(
        "app.services.auth.send_email_change_verification", _wrap_change(outbox, _spy)
    )
    monkeypatch.setattr("app.services.auth.send_password_reset_email", _wrap_reset(outbox, _spy))
    monkeypatch.setattr("app.services.auth.send_security_alert_email", _wrap_alert(outbox, _spy))
    return outbox


def _wrap_verify(
    _outbox: list[email_service.EmailPayload],
    spy: Any,
) -> Any:
    def _inner(*, to_email: str, full_name: str, token: str, settings: Settings) -> None:
        spy(
            email_service.EmailPayload(
                to_email=to_email,
                subject="Verify your CreatorConnect email address",
                text_body=token,
                html_body=token,
                action_url=f"{settings.frontend_public_url}/verify-email?token={token}",
            ),
            settings,
        )

    return _inner


def _wrap_change(
    _outbox: list[email_service.EmailPayload],
    spy: Any,
) -> Any:
    def _inner(*, new_email: str, full_name: str, token: str, settings: Settings) -> None:
        spy(
            email_service.EmailPayload(
                to_email=new_email,
                subject="Confirm your new CreatorConnect email address",
                text_body=token,
                html_body=token,
                action_url=f"{settings.frontend_public_url}/verify-email?token={token}",
            ),
            settings,
        )

    return _inner


def _wrap_reset(
    _outbox: list[email_service.EmailPayload],
    spy: Any,
) -> Any:
    def _inner(*, to_email: str, full_name: str, token: str, settings: Settings) -> None:
        spy(
            email_service.EmailPayload(
                to_email=to_email,
                subject="Reset your CreatorConnect password",
                text_body=token,
                html_body=token,
                action_url=f"{settings.frontend_public_url}/reset-password?token={token}",
            ),
            settings,
        )

    return _inner


def _wrap_alert(
    _outbox: list[email_service.EmailPayload],
    spy: Any,
) -> Any:
    def _inner(*, to_email: str, full_name: str, event_summary: str, settings: Settings) -> None:
        spy(
            email_service.EmailPayload(
                to_email=to_email,
                subject="CreatorConnect security alert",
                text_body=event_summary,
                html_body=event_summary,
            ),
            settings,
        )

    return _inner


@pytest.fixture
def auth_client(
    test_settings: Settings,
    fake_db: InMemoryRelationalSession,
    captured_emails: list[email_service.EmailPayload],
) -> Generator[TestClient, None, None]:
    auth_rate_limiter.reset()
    get_settings.cache_clear()
    app = create_app(settings=test_settings)
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_db] = lambda: fake_db

    @app.get("/api/v1/_test/verified-only")
    def _verified_route(user: User = Depends(get_verified_user)) -> dict[str, str]:
        return {"user_id": str(user.id)}

    @app.get("/api/v1/_test/admin-only")
    def _admin_route(user: User = Depends(require_admin)) -> dict[str, str]:
        return {"admin_id": str(user.id)}

    @app.get("/api/v1/_test/current-only")
    def _current_route(user: User = Depends(get_current_user)) -> dict[str, str]:
        return {"user_id": str(user.id)}

    with TestClient(app, raise_server_exceptions=False) as client:
        yield client
    auth_rate_limiter.reset()
    get_settings.cache_clear()


def _extract_token(payload: email_service.EmailPayload) -> str:
    assert payload.action_url is not None
    return payload.action_url.split("token=", 1)[1]


def test_password_strength_and_argon2_hashing() -> None:
    assert any("10 characters" in err for err in validate_password_strength("Short1"))
    assert any("digit" in err for err in validate_password_strength("NoDigitsAnywhereHere"))
    assert any("letter" in err for err in validate_password_strength("123456789012"))
    assert any("too common" in err for err in validate_password_strength("Password123"))
    assert any(
        "email" in err
        for err in validate_password_strength("adarshkumar99!", email="adarshkumar@example.dev")
    )
    assert validate_password_strength("CalmVectorOrbit#2026", email="maya@example.dev") == []

    hashed = hash_password("CalmVectorOrbit#2026")
    assert hashed.startswith("$argon2id$")
    assert verify_password("CalmVectorOrbit#2026", hashed) == (True, False)
    assert verify_password("WrongPass123", hashed) == (False, False)


def test_jwt_validation_and_user_agent_summary(test_settings: Settings) -> None:
    uid = uuid.uuid4()
    token = create_access_token(user_id=uid, role="member", settings=test_settings)
    claims = decode_access_token(token, test_settings)
    assert claims.user_id == uid
    assert claims.role == "member"

    expired = create_access_token(
        user_id=uid,
        role="member",
        settings=test_settings,
        now=datetime.now(UTC) - timedelta(hours=2),
    )
    with pytest.raises(AppError) as exc_info:
        decode_access_token(expired, test_settings)
    assert exc_info.value.status_code == 401

    assert (
        summarize_user_agent("Mozilla/5.0 (Windows NT 10.0) Chrome/128.0.0.0 Safari/537.36")
        == "Chrome on Windows"
    )
    assert "Unknown" in summarize_user_agent(None)


def test_smtp_email_delivery_uses_configured_mail_catcher(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[dict[str, Any]] = []

    class _FakeSmtp:
        def __init__(self, host: str, port: int, timeout: int = 10) -> None:
            sent.append({"host": host, "port": port, "timeout": timeout})

        def __enter__(self) -> _FakeSmtp:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def starttls(self) -> None:
            return None

        def login(self, _user: str, _pw: str) -> None:
            return None

        def send_message(self, msg: Any) -> None:
            sent[-1]["to"] = msg["To"]
            sent[-1]["subject"] = msg["Subject"]

    monkeypatch.setattr("app.services.email.smtplib.SMTP", _FakeSmtp)
    smtp_settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:pw@localhost:5432/cc",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        email_provider="smtp",
        smtp_host="localhost",
        smtp_port=1025,
    )
    email_service.send_verification_email(
        to_email="maya@example.dev",
        full_name="Maya Chen",
        token="tok-1234567890abcdef",
        settings=smtp_settings,
    )
    assert len(sent) == 1
    assert sent[0]["host"] == "localhost"
    assert sent[0]["port"] == 1025
    assert sent[0]["to"] == "maya@example.dev"


def test_register_verify_email_and_username_collision(
    auth_client: TestClient,
    fake_db: InMemoryRelationalSession,
    captured_emails: list[email_service.EmailPayload],
) -> None:
    res = auth_client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Maya Chen",
            "email": "Maya.Chen@Example.dev",
            "password": "BrightPhoton!2026",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["email"] == "maya.chen@example.dev"
    assert body["is_verified"] is False
    assert body["profile"]["username"] == "maya_chen"

    # Both httpOnly cookies issued with restricted refresh path
    set_cookie_headers = res.headers.get_list("set-cookie")
    joined_cookies = "\n".join(set_cookie_headers).lower()
    assert ACCESS_COOKIE_NAME in joined_cookies
    assert REFRESH_COOKIE_NAME in joined_cookies
    assert "httponly" in joined_cookies
    assert "path=/api/v1/auth" in joined_cookies

    # Token saved hashed, never plaintext
    assert len(captured_emails) == 1
    verify_token = _extract_token(captured_emails[0])
    assert fake_db.tables[EmailVerificationToken][0].token_hash != verify_token

    # Unverified user blocked from verified-only actions
    blocked = auth_client.get("/api/v1/_test/verified-only")
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "email_not_verified"

    # Admin-only rejects member
    forbidden = auth_client.get("/api/v1/_test/admin-only")
    assert forbidden.status_code == 403

    # Verify email unlocks capability and invalidates single-use token
    v_res = auth_client.post(
        "/api/v1/auth/verify-email",
        headers={"Origin": ORIGIN},
        json={"token": verify_token},
    )
    assert v_res.status_code == 200
    assert auth_client.get("/api/v1/_test/verified-only").status_code == 200

    reuse_verify = auth_client.post(
        "/api/v1/auth/verify-email",
        headers={"Origin": ORIGIN},
        json={"token": verify_token},
    )
    assert reuse_verify.status_code == 400

    # Register second creator sharing same full_name gets unique username suffix
    res2 = auth_client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Maya Chen",
            "email": "maya2@example.dev",
            "password": "SecondCreator!2026",
        },
    )
    assert res2.status_code == 201
    assert res2.json()["profile"]["username"] != "maya_chen"


def test_login_generic_errors_lockout_and_csrf_guards(auth_client: TestClient) -> None:
    auth_client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Rohan Das",
            "email": "rohan@example.dev",
            "password": "SecureCanvas!2026",
        },
    )
    auth_client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN})

    # Unknown email vs wrong password return identical message and error code
    unknown_res = auth_client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": "nobody@example.dev", "password": "SecureCanvas!2026"},
    )
    assert unknown_res.status_code == 401
    assert unknown_res.json()["error"]["code"] == "invalid_credentials"

    # Five failures from same IP trigger lockout with Retry-After
    # (1 unknown + 3 wrong = 4 failures -> 401, 5th -> 429)
    for _ in range(3):
        bad_res = auth_client.post(
            "/api/v1/auth/login",
            headers={"Origin": ORIGIN},
            json={"email": "rohan@example.dev", "password": "WrongPassword99"},
        )
        assert bad_res.status_code == 401
        assert bad_res.json()["error"]["message"] == unknown_res.json()["error"]["message"]

    locked_res = auth_client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": "rohan@example.dev", "password": "WrongPassword99"},
    )
    assert locked_res.status_code == 429
    assert int(locked_res.headers["retry-after"]) >= 1

    auth_rate_limiter.reset()
    ok_res = auth_client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": "rohan@example.dev", "password": "SecureCanvas!2026"},
    )
    assert ok_res.status_code == 200

    # CSRF protection: missing Origin/Referer while cookies attached -> 403
    no_origin_res = auth_client.post("/api/v1/auth/logout")
    assert no_origin_res.status_code == 403
    assert no_origin_res.json()["error"]["code"] == "csrf_origin_required"

    # CSRF protection: untrusted Origin -> 403
    evil_origin = auth_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "https://evil.attacker.test"},
    )
    assert evil_origin.status_code == 403
    assert evil_origin.json()["error"]["code"] == "csrf_origin_mismatch"

    # CSRF protection: non-JSON Content-Type -> 415
    form_post = auth_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": ORIGIN, "Content-Type": "application/x-www-form-urlencoded"},
        content="a=1",
    )
    assert form_post.status_code == 415


def test_refresh_rotation_and_reuse_detection_revokes_family(
    auth_client: TestClient,
) -> None:
    auth_client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Klara Sato",
            "email": "klara@example.dev",
            "password": "TokenRotation!2026",
        },
    )
    token_1 = auth_client.cookies.get(REFRESH_COOKIE_NAME)
    assert token_1 is not None

    # Legitimate refresh rotates token_1 -> token_2
    r1 = auth_client.post("/api/v1/auth/refresh", headers={"Origin": ORIGIN})
    assert r1.status_code == 200
    token_2 = auth_client.cookies.get(REFRESH_COOKIE_NAME)
    assert token_2 is not None and token_2 != token_1

    # Attacker replays already-rotated token_1 -> 401 refresh_token_reused & revokes token_2 too
    auth_client.cookies.set(REFRESH_COOKIE_NAME, token_1, path="/api/v1/auth")
    replay = auth_client.post("/api/v1/auth/refresh", headers={"Origin": ORIGIN})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "refresh_token_reused"

    # Legitimate holder's token_2 must also be revoked now (family revoked)
    auth_client.cookies.set(REFRESH_COOKIE_NAME, token_2, path="/api/v1/auth")
    subsequent = auth_client.post("/api/v1/auth/refresh", headers={"Origin": ORIGIN})
    assert subsequent.status_code == 401


def test_forgot_reset_change_password_email_sessions_and_delete(
    auth_client: TestClient,
    fake_db: InMemoryRelationalSession,
    captured_emails: list[email_service.EmailPayload],
) -> None:
    # Resend verification rate-limit & reset flow
    reg = auth_client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Arjun Verma",
            "email": "arjun@example.dev",
            "password": "InitialPass!2026",
        },
    )
    assert reg.status_code == 201
    for _ in range(3):
        assert (
            auth_client.post(
                "/api/v1/auth/resend-verification", headers={"Origin": ORIGIN}
            ).status_code
            == 200
        )
    rate_limited = auth_client.post("/api/v1/auth/resend-verification", headers={"Origin": ORIGIN})
    assert rate_limited.status_code == 429

    # Forgot password: unknown vs known identical response
    f_unknown = auth_client.post(
        "/api/v1/auth/forgot-password",
        headers={"Origin": ORIGIN},
        json={"email": "missing@example.dev"},
    )
    f_known = auth_client.post(
        "/api/v1/auth/forgot-password",
        headers={"Origin": ORIGIN},
        json={"email": "arjun@example.dev"},
    )
    assert f_unknown.status_code == 200 and f_known.status_code == 200
    assert f_unknown.json()["message"] == f_known.json()["message"]

    reset_tok = _extract_token(captured_emails[-1])
    r_res = auth_client.post(
        "/api/v1/auth/reset-password",
        headers={"Origin": ORIGIN},
        json={"token": reset_tok, "new_password": "ResetStrong!2026"},
    )
    assert r_res.status_code == 200
    assert "security alert" in captured_emails[-1].subject.lower()

    # Sessions were revoked by reset; previous access/refresh refresh fails
    assert auth_client.post("/api/v1/auth/refresh", headers={"Origin": ORIGIN}).status_code == 401

    # Re-login creates two sessions cleanly
    auth_client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN, "User-Agent": "Mozilla/5.0 Windows Chrome/128.0"},
        json={"email": "arjun@example.dev", "password": "ResetStrong!2026"},
    )
    first_refresh = auth_client.cookies.get(REFRESH_COOKIE_NAME)
    auth_client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN, "User-Agent": "Mozilla/5.0 Macintosh Firefox/130.0"},
        json={"email": "arjun@example.dev", "password": "ResetStrong!2026"},
    )
    sessions_res = auth_client.get("/api/v1/auth/sessions")
    assert sessions_res.status_code == 200
    sessions_data = sessions_res.json()
    assert sessions_data["total"] == 2
    assert sum(1 for item in sessions_data["items"] if item["is_current"]) == 1

    other_session_id = next(item["id"] for item in sessions_data["items"] if not item["is_current"])
    del_sess = auth_client.delete(
        f"/api/v1/auth/sessions/{other_session_id}",
        headers={"Origin": ORIGIN},
    )
    assert del_sess.status_code == 204
    assert first_refresh != auth_client.cookies.get(REFRESH_COOKIE_NAME)

    # Change password keeps current session while revoking others
    cp_res = auth_client.post(
        "/api/v1/auth/change-password",
        headers={"Origin": ORIGIN},
        json={
            "current_password": "ResetStrong!2026",
            "new_password": "UpdatedPass!2026",
        },
    )
    assert cp_res.status_code == 200
    assert auth_client.get("/api/v1/_test/current-only").status_code == 200

    # Change email stores pending address without switching until verified
    ce_res = auth_client.post(
        "/api/v1/auth/change-email",
        headers={"Origin": ORIGIN},
        json={"password": "UpdatedPass!2026", "new_email": "arjun.new@example.dev"},
    )
    assert ce_res.status_code == 200
    assert auth_client.get("/api/v1/auth/me").json()["email"] == "arjun@example.dev"

    confirm_tok = _extract_token(captured_emails[-1])
    assert (
        auth_client.post(
            "/api/v1/auth/verify-email",
            headers={"Origin": ORIGIN},
            json={"token": confirm_tok},
        ).status_code
        == 200
    )
    assert auth_client.get("/api/v1/auth/me").json()["email"] == "arjun.new@example.dev"

    # Active project ownership blocks account deletion until resolved
    user_id = fake_db.tables[User][0].id
    owned_project = Project(
        id=uuid.uuid4(),
        owner_id=user_id,
        title="Active Project",
        slug="active-project",
        summary="Summary",
        category="Web Apps",
        stage="idea",
        status="open",
        deleted_at=None,
    )
    fake_db.add(owned_project)

    blocked_del = auth_client.post(
        "/api/v1/auth/delete-account",
        headers={"Origin": ORIGIN},
        json={"password": "UpdatedPass!2026", "cooling_off": True},
    )
    assert blocked_del.status_code == 409
    assert blocked_del.json()["error"]["code"] == "active_owned_projects"

    # Mark project archived -> 14-day cooling-off deletion succeeds
    owned_project.status = "archived"
    scheduled_del = auth_client.post(
        "/api/v1/auth/delete-account",
        headers={"Origin": ORIGIN},
        json={"password": "UpdatedPass!2026", "cooling_off": True},
    )
    assert scheduled_del.status_code == 200
    assert fake_db.tables[User][0].is_active is False
    assert fake_db.tables[User][0].deletion_scheduled_at is not None


def test_project_authorization_helpers() -> None:
    db = InMemoryRelationalSession()
    owner = User(id=uuid.uuid4(), email="o@e.dev", password_hash="x", role="member", is_active=True)
    member = User(
        id=uuid.uuid4(), email="m@e.dev", password_hash="x", role="member", is_active=True
    )
    outsider = User(
        id=uuid.uuid4(), email="u@e.dev", password_hash="x", role="member", is_active=True
    )
    admin = User(id=uuid.uuid4(), email="a@e.dev", password_hash="x", role="admin", is_active=True)
    for usr in (owner, member, outsider, admin):
        db.add(usr)

    draft_proj = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="Secret Draft",
        slug="secret-draft",
        summary="Private",
        category="Web Apps",
        stage="idea",
        status="draft",
        deleted_at=None,
    )
    open_proj = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="Open Project",
        slug="open-project",
        summary="Public",
        category="Web Apps",
        stage="building",
        status="open",
        deleted_at=None,
    )
    db.add(draft_proj)
    db.add(open_proj)
    db.add(Membership(id=uuid.uuid4(), project_id=open_proj.id, user_id=member.id, is_owner=False))

    assert get_viewable_project(draft_proj.id, db, owner).id == draft_proj.id  # type: ignore[arg-type]
    assert get_viewable_project(draft_proj.id, db, admin).id == draft_proj.id  # type: ignore[arg-type]
    with pytest.raises(AppError) as anon_err:
        get_viewable_project(draft_proj.id, db, None)  # type: ignore[arg-type]
    assert anon_err.value.status_code == 404

    assert require_project_owner(open_proj.id, db, owner).id == open_proj.id  # type: ignore[arg-type]
    with pytest.raises(AppError) as non_owner_err:
        require_project_owner(open_proj.id, db, member)  # type: ignore[arg-type]
    assert non_owner_err.value.status_code == 403

    assert require_project_member(open_proj.id, db, member).id == open_proj.id  # type: ignore[arg-type]
    with pytest.raises(AppError) as outsider_err:
        require_project_member(open_proj.id, db, outsider)  # type: ignore[arg-type]
    assert outsider_err.value.status_code == 403
