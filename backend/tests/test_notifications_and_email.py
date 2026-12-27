from __future__ import annotations

import threading
import uuid
from collections.abc import Generator, Iterable
from datetime import UTC, date, datetime, timedelta
from operator import attrgetter
from typing import Any

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import get_db
from app.core.rate_limit import auth_rate_limiter
from app.factory import create_app
from app.jobs.maintenance import (
    finalize_deactivated_accounts,
    purge_expired_tokens_and_old_notifications,
    send_daily_digests,
    send_due_soon_reminders,
)
from app.models.collaboration import (
    ActivityEvent,
    Discussion,
    DiscussionComment,
    DiscussionRead,
    Milestone,
    Task,
    TaskComment,
)
from app.models.engagement import Notification, NotificationPreference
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
from app.models.project import Project, ProjectRole
from app.models.recruitment import Membership
from app.services.email import (
    EmailPayload,
    generate_unsubscribe_token,
    render_branded_email,
    send_email_with_retry,
    verify_unsubscribe_token,
)
from app.services.notifications import (
    EVENT_CATALOG,
    dispatch_notification,
    extract_mentioned_usernames,
)
from fastapi.testclient import TestClient
from sqlalchemy.sql import operators
from sqlalchemy.sql.dml import Delete, Update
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


class InMemoryNotificationSession:
    """Thread-safe in-memory ORM session covering Phase 10 notification and job models."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.tables: dict[type[Any], list[Any]] = {
            User: [],
            Profile: [],
            RefreshSession: [],
            EmailVerificationToken: [],
            PasswordResetToken: [],
            AuditLog: [],
            Project: [],
            ProjectRole: [],
            Membership: [],
            Milestone: [],
            Task: [],
            TaskComment: [],
            Discussion: [],
            DiscussionComment: [],
            DiscussionRead: [],
            ActivityEvent: [],
            Notification: [],
            NotificationPreference: [],
        }

    def add(self, obj: Any) -> None:
        with self._lock:
            now = datetime.now(UTC)
            if getattr(obj, "id", None) is None and hasattr(obj, "id"):
                obj.id = uuid.uuid4()
            if hasattr(obj, "created_at") and getattr(obj, "created_at", None) is None:
                obj.created_at = now
            if hasattr(obj, "updated_at") and getattr(obj, "updated_at", None) is None:
                obj.updated_at = now
            if hasattr(obj, "is_active") and getattr(obj, "is_active", None) is None:
                obj.is_active = True
            if hasattr(obj, "data") and getattr(obj, "data", None) is None:
                obj.data = {}
            if hasattr(obj, "links") and getattr(obj, "links", None) is None:
                obj.links = {}
            if hasattr(obj, "metadata_json") and getattr(obj, "metadata_json", None) is None:
                obj.metadata_json = {}
            if hasattr(obj, "onboarding_step") and getattr(obj, "onboarding_step", None) is None:
                obj.onboarding_step = 1
            if isinstance(obj, Task) and getattr(obj, "status", None) is None:
                obj.status = "todo"
            if isinstance(obj, Milestone) and getattr(obj, "status", None) is None:
                obj.status = "open"
            self.tables.setdefault(type(obj), []).append(obj)

    def flush(self) -> None:
        return None

    def commit(self) -> None:
        with self._lock:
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
            val = InMemoryNotificationSession._resolve_operand(row, inner)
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
                raise TypeError(f"Unsupported SQL expression: {expr!r}")
            left = InMemoryNotificationSession._resolve_operand(row, expr.left)
            right = InMemoryNotificationSession._resolve_operand(row, expr.right)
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
            elif op is operators.lt:
                if left is None or not (left < right):
                    return False
            elif op is operators.in_op:
                if left not in (right or ()):
                    return False
            elif op is operators.not_in_op:
                if left in (right or ()):
                    return False
            else:
                raise TypeError(f"Unsupported operator: {op!r}")
        return True

    def _query_rows(self, stmt: Any) -> tuple[list[Any], Any]:
        with self._lock:
            col_descs = stmt.column_descriptions
            entity = col_descs[0]["entity"]
            rows = list(self.tables.get(entity, []))
            matched = [r for r in rows if self._matches(r, stmt._where_criteria)]
            if getattr(stmt, "_order_by_clauses", None):
                for clause in reversed(stmt._order_by_clauses):
                    desc = (
                        isinstance(clause, UnaryExpression) and clause.modifier is operators.desc_op
                    )
                    target = clause.element if isinstance(clause, UnaryExpression) else clause
                    attr = str(getattr(target, "key", None) or getattr(target, "name", ""))
                    matched.sort(key=attrgetter(attr), reverse=desc)
            return matched, col_descs[0]

    def scalar(self, stmt: Any) -> Any:
        rows, desc = self._query_rows(stmt)
        if not rows:
            return None
        expr = desc["expr"]
        key = getattr(expr, "key", None) or getattr(expr, "name", None)
        if desc["entity"] is expr:
            return rows[0]
        if isinstance(key, str) and hasattr(rows[0], key):
            return getattr(rows[0], key)
        return rows[0]

    def scalars(self, stmt: Any) -> _ScalarResult:
        rows, _desc = self._query_rows(stmt)
        return _ScalarResult(rows)

    def execute(self, stmt: Any) -> None:
        with self._lock:
            if isinstance(stmt, Delete):
                entity = stmt.table
                target_name = getattr(entity, "name", None)
                for model_cls, rows in self.tables.items():
                    cls_table = getattr(model_cls, "__table__", None)
                    if cls_table is entity or (
                        target_name is not None and getattr(cls_table, "name", None) == target_name
                    ):
                        self.tables[model_cls] = [
                            r for r in rows if not self._matches(r, stmt._where_criteria)
                        ]
                        return
                return
            if isinstance(stmt, Update):
                entity = stmt.table
                raw_values: dict[Any, Any] = dict(stmt._values) if stmt._values is not None else {}
                values = {
                    (k.key if hasattr(k, "key") else str(k)): self._resolve_operand(None, v)
                    for k, v in raw_values.items()
                }
                for model_cls, rows in self.tables.items():
                    if getattr(model_cls, "__table__", None) is entity:
                        for row in rows:
                            if self._matches(row, stmt._where_criteria):
                                for attr, val in values.items():
                                    setattr(row, attr, val)
                        return
                return
            raise TypeError(f"Unsupported execute statement: {stmt!r}")


@pytest.fixture
def notif_env() -> Generator[tuple[TestClient, InMemoryNotificationSession, Settings], None, None]:
    auth_rate_limiter.reset()
    fake_db = InMemoryNotificationSession()
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:creatorconnect_dev_password@localhost:5432/creatorconnect",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        allowed_origins=[ORIGIN],
        email_provider="console",
        frontend_public_url=ORIGIN,
    )
    get_settings.cache_clear()
    app = create_app(settings=settings)

    def _override_db() -> Generator[InMemoryNotificationSession, None, None]:
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, fake_db, settings
    app.dependency_overrides.clear()
    get_settings.cache_clear()


def _register_and_verify(
    client: TestClient,
    fake_db: InMemoryNotificationSession,
    *,
    email: str,
    full_name: str,
    username: str,
    password: str = "StrongPass123!",
) -> User:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
        headers={"Origin": ORIGIN},
    )
    assert resp.status_code == 201, resp.text
    user: User = next(u for u in fake_db.tables[User] if u.email == email.lower())
    user.email_verified_at = datetime.now(UTC)
    profile = next(p for p in fake_db.tables[Profile] if p.user_id == user.id)
    profile.username = username
    return user


def _login(client: TestClient, email: str, password: str = "StrongPass123!") -> None:
    client.cookies.clear()
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"Origin": ORIGIN},
    )
    assert resp.status_code == 200, resp.text


def test_event_catalog_preferences_and_security_email_lock(
    notif_env: tuple[TestClient, InMemoryNotificationSession, Settings],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, fake_db, settings = notif_env
    assert len(EVENT_CATALOG) == 16

    sent_emails: list[EmailPayload] = []
    monkeypatch.setattr(
        "app.services.notifications.enqueue_email_delivery",
        lambda payload, _settings: sent_emails.append(payload),
    )

    user = _register_and_verify(
        client,
        fake_db,
        email="alice@example.com",
        full_name="Alice Creator",
        username="alice_dev",
    )
    _login(client, "alice@example.com")

    # Fetch defaults
    prefs_resp = client.get("/api/v1/notifications/preferences")
    assert prefs_resp.status_code == 200
    items_by_type = {item["type"]: item for item in prefs_resp.json()["items"]}
    assert len(items_by_type) == 16
    assert items_by_type["security.alert"]["email_locked"] is True
    assert items_by_type["application.submitted"]["email_mode"] == "immediate"
    assert items_by_type["task.assigned"]["email_mode"] == "digest"

    # Attempt to turn off both channels on application.submitted and security.alert
    update_resp = client.put(
        "/api/v1/notifications/preferences",
        json={
            "preferences": [
                {"type": "application.submitted", "in_app": False, "email": False},
                {"type": "security.alert", "in_app": False, "email": False},
            ]
        },
        headers={"Origin": ORIGIN},
    )
    assert update_resp.status_code == 200, update_resp.text
    updated = {item["type"]: item for item in update_resp.json()["items"]}
    assert updated["application.submitted"]["in_app"] is False
    assert updated["application.submitted"]["email"] is False
    assert updated["security.alert"]["in_app"] is False
    # Mandatory security email stays enabled even when caller asks for False
    assert updated["security.alert"]["email"] is True

    # Dispatch respects both rules
    suppressed = dispatch_notification(
        fake_db,  # type: ignore[arg-type]
        user_id=user.id,
        notif_type="application.submitted",
        title="New application",
        body="Bob applied.",
        link="/projects/demo",
        settings=settings,
    )
    assert suppressed is None
    assert len(sent_emails) == 0

    security_notif = dispatch_notification(
        fake_db,  # type: ignore[arg-type]
        user_id=user.id,
        notif_type="security.alert",
        title="New sign-in detected",
        body="A new sign-in occurred from Firefox.",
        link="/settings/security",
        settings=settings,
    )
    assert security_notif is None
    assert len(sent_emails) == 1
    assert sent_emails[0].unsubscribe_url is None


def test_branded_email_rendering_and_retry_backoff(
    notif_env: tuple[TestClient, InMemoryNotificationSession, Settings],
) -> None:
    _client, _fake_db, settings = notif_env
    uid = uuid.uuid4()
    token = generate_unsubscribe_token(
        user_id=uid,
        event_type="application.submitted",
        settings=settings,
    )
    assert verify_unsubscribe_token(token, settings) == (uid, "application.submitted")
    assert verify_unsubscribe_token(f"{token}tampered", settings) is None

    unsub_url = f"{ORIGIN}/api/v1/notifications/unsubscribe?token={token}"
    regular = render_branded_email(
        to_email="dev@example.com",
        subject="Application accepted",
        headline="Welcome aboard",
        greeting_name="Dev",
        paragraphs=["You were accepted to Campus Pantry."],
        action_label="Open workspace",
        action_url=f"{ORIGIN}/workspace/123",
        settings=settings,
        unsubscribe_url=unsub_url,
        is_security=False,
    )
    assert "CreatorConnect" in regular.html_body
    assert "Open workspace" in regular.html_body
    assert "/settings/notifications" in regular.html_body
    assert unsub_url in regular.html_body
    assert unsub_url in regular.text_body
    assert "Welcome aboard" in regular.text_body

    security = render_branded_email(
        to_email="dev@example.com",
        subject="Security alert",
        headline="Password changed",
        greeting_name="Dev",
        paragraphs=["Your password was changed."],
        action_label="Review security",
        action_url=f"{ORIGIN}/settings/security",
        settings=settings,
        unsubscribe_url=unsub_url,
        is_security=True,
    )
    assert security.unsubscribe_url is None
    assert unsub_url not in security.html_body
    assert "mandatory account security email" in security.html_body

    # Retry succeeds on 3rd attempt with exponential backoff
    attempts = 0
    sleeps: list[float] = []

    def _flaky_sender(_payload: EmailPayload, _settings: Settings) -> None:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            raise RuntimeError("transient SMTP error")

    ok = send_email_with_retry(
        regular,
        settings,
        sender=_flaky_sender,
        max_attempts=3,
        base_backoff_seconds=0.5,
        sleep_fn=sleeps.append,
    )
    assert ok is True
    assert attempts == 3
    assert sleeps == [0.5, 1.0]

    # Retry exhaustion logs cleanly and returns False instead of raising
    def _always_fail(_payload: EmailPayload, _settings: Settings) -> None:
        raise RuntimeError("permanent failure")

    fail_sleeps: list[float] = []
    failed = send_email_with_retry(
        regular,
        settings,
        sender=_always_fail,
        max_attempts=3,
        base_backoff_seconds=0.1,
        sleep_fn=fail_sleeps.append,
    )
    assert failed is False
    assert fail_sleeps == [0.1, 0.2]


def test_notifications_inbox_filtering_read_states_and_unsubscribe(
    notif_env: tuple[TestClient, InMemoryNotificationSession, Settings],
) -> None:
    client, fake_db, settings = notif_env
    alice = _register_and_verify(
        client, fake_db, email="alice2@example.com", full_name="Alice", username="alice2"
    )
    bob = _register_and_verify(
        client, fake_db, email="bob2@example.com", full_name="Bob", username="bob2"
    )

    now = datetime.now(UTC)
    n1 = Notification(
        id=uuid.uuid4(),
        user_id=alice.id,
        type="task.assigned",
        title="Task 1",
        body="First task",
        link="/workspace/p1/tasks",
        data={},
        read_at=None,
        created_at=now - timedelta(minutes=30),
    )
    n2 = Notification(
        id=uuid.uuid4(),
        user_id=alice.id,
        type="mention.created",
        title="Mention 2",
        body="Second mention",
        link="/workspace/p1/discussions",
        data={},
        read_at=None,
        created_at=now - timedelta(minutes=10),
    )
    n3 = Notification(
        id=uuid.uuid4(),
        user_id=alice.id,
        type="application.accepted",
        title="Accepted 3",
        body="Already read",
        link="/projects/demo",
        data={},
        read_at=now - timedelta(minutes=5),
        created_at=now - timedelta(minutes=20),
    )
    bob_notif = Notification(
        id=uuid.uuid4(),
        user_id=bob.id,
        type="task.assigned",
        title="Bob private",
        body="Not for Alice",
        link="/workspace/p2/tasks",
        data={},
        read_at=None,
        created_at=now,
    )
    fake_db.tables[Notification].extend([n1, n2, n3, bob_notif])

    _login(client, "alice2@example.com")

    count_resp = client.get("/api/v1/notifications/unread-count")
    assert count_resp.status_code == 200
    assert count_resp.json()["unread_count"] == 2

    all_resp = client.get("/api/v1/notifications?filter=all&page=1&page_size=2")
    assert all_resp.status_code == 200
    body = all_resp.json()
    assert body["total"] == 3
    assert body["unread_count"] == 2
    assert [item["title"] for item in body["items"]] == ["Mention 2", "Accepted 3"]

    unread_resp = client.get("/api/v1/notifications?filter=unread")
    assert unread_resp.status_code == 200
    assert unread_resp.json()["total"] == 2
    assert [item["title"] for item in unread_resp.json()["items"]] == ["Mention 2", "Task 1"]

    # Cross-user isolation
    other_read = client.post(
        f"/api/v1/notifications/{bob_notif.id}/read",
        headers={"Origin": ORIGIN},
    )
    assert other_read.status_code == 404

    # Single mark read is idempotent
    single = client.post(f"/api/v1/notifications/{n2.id}/read", headers={"Origin": ORIGIN})
    assert single.status_code == 200
    assert single.json()["read_at"] is not None
    assert client.get("/api/v1/notifications/unread-count").json()["unread_count"] == 1

    # Mark all read
    mark_all = client.post("/api/v1/notifications/read-all", headers={"Origin": ORIGIN})
    assert mark_all.status_code == 200
    assert mark_all.json()["updated_count"] == 1
    assert client.get("/api/v1/notifications/unread-count").json()["unread_count"] == 0

    # Public one-click unsubscribe works without auth cookies
    client.cookies.clear()
    valid_token = generate_unsubscribe_token(
        user_id=alice.id,
        event_type="task.assigned",
        settings=settings,
    )
    unsub_ok = client.get(f"/api/v1/notifications/unsubscribe?token={valid_token}")
    assert unsub_ok.status_code == 200
    assert unsub_ok.json()["email_enabled"] is False

    unsub_bad = client.get("/api/v1/notifications/unsubscribe?token=not-a-valid-token")
    assert unsub_bad.status_code == 400

    sec_token = generate_unsubscribe_token(
        user_id=alice.id,
        event_type="security.alert",
        settings=settings,
    )
    unsub_sec = client.get(f"/api/v1/notifications/unsubscribe?token={sec_token}")
    assert unsub_sec.status_code == 409


def test_workspace_mentions_notify_only_active_members(
    notif_env: tuple[TestClient, InMemoryNotificationSession, Settings],
) -> None:
    client, fake_db, _settings = notif_env
    assert extract_mentioned_usernames("Hey @Maya_Dev and @maya_dev, cc @ghost email@test.com") == {
        "maya_dev",
        "ghost",
    }

    owner = _register_and_verify(
        client, fake_db, email="owner@example.com", full_name="Owner", username="owner_dev"
    )
    maya = _register_and_verify(
        client, fake_db, email="maya@example.com", full_name="Maya", username="maya_dev"
    )
    outsider = _register_and_verify(
        client, fake_db, email="out@example.com", full_name="Outsider", username="outside_user"
    )
    project = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="Campus Transit",
        slug="campus-transit",
        summary="Live bus times",
        description="A calm real-time map for campus shuttles.",
        category="Web App",
        status="in_progress",
        published_at=datetime.now(UTC),
    )
    role = ProjectRole(
        id=uuid.uuid4(),
        project_id=project.id,
        title="Frontend Engineer",
        slots=1,
        filled_count=1,
        is_open=False,
    )
    membership = Membership(
        id=uuid.uuid4(),
        project_id=project.id,
        user_id=maya.id,
        role_id=role.id,
        is_owner=False,
    )
    fake_db.tables[Project].append(project)
    fake_db.tables[ProjectRole].append(role)
    fake_db.tables[Membership].append(membership)

    _login(client, "owner@example.com")
    disc_resp = client.post(
        f"/api/v1/workspace/{project.id}/discussions",
        json={
            "title": "Kickoff plan",
            "body": "Looping in @maya_dev (not @owner_dev and not @outside_user).",
            "is_announcement": False,
        },
        headers={"Origin": ORIGIN},
    )
    assert disc_resp.status_code == 201, disc_resp.text

    mentions = [n for n in fake_db.tables[Notification] if n.type == "mention.created"]
    assert len(mentions) == 1
    assert mentions[0].user_id == maya.id
    assert all(n.user_id != outsider.id for n in fake_db.tables[Notification])

    # Task comment mentions also work cleanly
    task_resp = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        json={"title": "Wire GTFS feed", "status": "todo", "priority": "high"},
        headers={"Origin": ORIGIN},
    )
    assert task_resp.status_code == 201, task_resp.text
    task_id = task_resp.json()["id"]

    comment_resp = client.post(
        f"/api/v1/tasks/{task_id}/comments",
        json={"body": "Can @maya_dev check the parser? @outside_user ignored."},
        headers={"Origin": ORIGIN},
    )
    assert comment_resp.status_code == 201, comment_resp.text
    mentions_after = [n for n in fake_db.tables[Notification] if n.type == "mention.created"]
    assert len(mentions_after) == 2
    assert mentions_after[1].user_id == maya.id


def test_scheduled_maintenance_jobs_are_idempotent(
    notif_env: tuple[TestClient, InMemoryNotificationSession, Settings],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _client, fake_db, settings = notif_env
    now = datetime(2026, 6, 15, 12, 0, tzinfo=UTC)
    today = now.date()

    owner = User(
        id=uuid.uuid4(),
        email="jobowner@example.com",
        password_hash="x",
        is_active=True,
        email_verified_at=now,
    )
    member = User(
        id=uuid.uuid4(),
        email="jobmember@example.com",
        password_hash="x",
        is_active=True,
        email_verified_at=now,
    )
    doomed = User(
        id=uuid.uuid4(),
        email="doomed@example.com",
        password_hash="x",
        is_active=True,
        email_verified_at=now,
        deletion_scheduled_at=now - timedelta(hours=2),
    )
    fake_db.tables[User].extend([owner, member, doomed])
    fake_db.tables[Profile].extend(
        [
            Profile(id=uuid.uuid4(), user_id=owner.id, full_name="Owner", username="jobowner"),
            Profile(id=uuid.uuid4(), user_id=member.id, full_name="Member", username="jobmember"),
            Profile(
                id=uuid.uuid4(),
                user_id=doomed.id,
                full_name="Doomed User",
                username="doomed_user",
                bio="Private bio",
                open_to_collaborate=True,
            ),
        ]
    )
    project = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="Study Sync",
        slug="study-sync",
        summary="Study planner",
        description="A shared planner for exam season.",
        category="Web App",
        status="in_progress",
    )
    fake_db.tables[Project].append(project)
    fake_db.tables[Membership].append(
        Membership(id=uuid.uuid4(), project_id=project.id, user_id=member.id, is_owner=False)
    )
    fake_db.tables[Task].extend(
        [
            Task(
                id=uuid.uuid4(),
                project_id=project.id,
                title="Finish API",
                status="in_progress",
                assignee_id=member.id,
                created_by=owner.id,
                due_date=today + timedelta(days=1),
                position=100,
            ),
            Task(
                id=uuid.uuid4(),
                project_id=project.id,
                title="Already done",
                status="done",
                assignee_id=member.id,
                created_by=owner.id,
                due_date=today,
                position=200,
            ),
            Task(
                id=uuid.uuid4(),
                project_id=project.id,
                title="Far future",
                status="todo",
                assignee_id=member.id,
                created_by=owner.id,
                due_date=date(2026, 7, 1),
                position=300,
            ),
        ]
    )
    fake_db.tables[Milestone].append(
        Milestone(
            id=uuid.uuid4(),
            project_id=project.id,
            title="Alpha demo",
            status="open",
            due_date=today + timedelta(days=2),
            display_order=1,
        )
    )

    # 1. Due-soon reminders (idempotent)
    first_reminders = send_due_soon_reminders(fake_db, settings=settings, now=now)  # type: ignore[arg-type]
    assert first_reminders == {"task_reminders": 1, "milestone_reminders": 2}
    second_reminders = send_due_soon_reminders(fake_db, settings=settings, now=now)  # type: ignore[arg-type]
    assert second_reminders == {"task_reminders": 0, "milestone_reminders": 0}

    # 2. Daily digests (idempotent)
    digest_emails: list[EmailPayload] = []
    monkeypatch.setattr(
        "app.jobs.maintenance.enqueue_email_delivery",
        lambda payload, _settings: digest_emails.append(payload),
    )
    assert send_daily_digests(fake_db, settings=settings, now=now) == 1  # type: ignore[arg-type]
    assert len(digest_emails) == 1
    assert send_daily_digests(fake_db, settings=settings, now=now) == 0  # type: ignore[arg-type]
    assert len(digest_emails) == 1

    # 3. Purge expired/used tokens & read notifications >= 90 days old (idempotent)
    fake_db.tables[EmailVerificationToken].extend(
        [
            EmailVerificationToken(
                id=uuid.uuid4(),
                user_id=owner.id,
                token_hash="expired_v",
                expires_at=now - timedelta(hours=1),
            ),
            EmailVerificationToken(
                id=uuid.uuid4(),
                user_id=owner.id,
                token_hash="valid_v",
                expires_at=now + timedelta(hours=12),
            ),
        ]
    )
    fake_db.tables[PasswordResetToken].extend(
        [
            PasswordResetToken(
                id=uuid.uuid4(),
                user_id=owner.id,
                token_hash="used_r",
                expires_at=now + timedelta(hours=12),
                used_at=now - timedelta(minutes=5),
            ),
        ]
    )
    old_read = Notification(
        id=uuid.uuid4(),
        user_id=owner.id,
        type="task.assigned",
        title="Old read",
        body="Should be purged",
        read_at=now - timedelta(days=95),
    )
    recent_read = Notification(
        id=uuid.uuid4(),
        user_id=owner.id,
        type="task.assigned",
        title="Recent read",
        body="Should remain",
        read_at=now - timedelta(days=10),
    )
    fake_db.tables[Notification].extend([old_read, recent_read])

    purged_first = purge_expired_tokens_and_old_notifications(fake_db, now=now)  # type: ignore[arg-type]
    assert purged_first == {
        "expired_verification_tokens": 1,
        "expired_reset_tokens": 1,
        "purged_notifications": 1,
    }
    purged_second = purge_expired_tokens_and_old_notifications(fake_db, now=now)  # type: ignore[arg-type]
    assert purged_second == {
        "expired_verification_tokens": 0,
        "expired_reset_tokens": 0,
        "purged_notifications": 0,
    }
    assert any(n.id == recent_read.id for n in fake_db.tables[Notification])
    assert len(fake_db.tables[EmailVerificationToken]) == 1

    # 4. Finalize deactivated accounts past cooling-off window (idempotent)
    fake_db.tables[RefreshSession].append(
        RefreshSession(
            id=uuid.uuid4(),
            user_id=doomed.id,
            family_id=uuid.uuid4(),
            token_hash="tok",
            expires_at=now + timedelta(days=7),
        )
    )
    assert finalize_deactivated_accounts(fake_db, now=now) == 1  # type: ignore[arg-type]
    assert doomed.is_active is False
    assert doomed.deleted_at == now
    assert doomed.email.endswith("@deleted.invalid")
    doomed_profile = next(p for p in fake_db.tables[Profile] if p.user_id == doomed.id)
    assert doomed_profile.full_name == "Deleted User"
    assert doomed_profile.bio is None
    assert fake_db.tables[RefreshSession][0].revoked_at == now
    assert any(a.action == "account.deletion_finalized" for a in fake_db.tables[AuditLog])
    assert finalize_deactivated_accounts(fake_db, now=now) == 0  # type: ignore[arg-type]
