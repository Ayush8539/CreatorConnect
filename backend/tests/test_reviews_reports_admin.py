from __future__ import annotations

import threading
import uuid
from collections.abc import Generator, Iterable
from datetime import UTC, datetime, timedelta
from operator import attrgetter
from typing import Any

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import get_db
from app.core.rate_limit import auth_rate_limiter
from app.factory import create_app
from app.models.collaboration import Discussion, DiscussionComment, TaskComment
from app.models.engagement import Notification, NotificationPreference, Report, Review
from app.models.identity import (
    AuditLog,
    EmailVerificationToken,
    User,
)
from app.models.identity import (
    Session as RefreshSession,
)
from app.models.profile import Profile, Skill, SkillAlias, SkillRequest, UserSkill
from app.models.project import Project, ProjectRole, RoleSkill
from app.models.recruitment import Application, Membership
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


class InMemoryModerationSession:
    """Thread-safe in-memory ORM session covering Phase 11 models."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.tables: dict[type[Any], list[Any]] = {
            User: [],
            Profile: [],
            RefreshSession: [],
            EmailVerificationToken: [],
            AuditLog: [],
            Project: [],
            ProjectRole: [],
            RoleSkill: [],
            Application: [],
            Membership: [],
            Skill: [],
            SkillAlias: [],
            SkillRequest: [],
            UserSkill: [],
            Discussion: [],
            DiscussionComment: [],
            TaskComment: [],
            Review: [],
            Report: [],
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
            if isinstance(obj, Report) and getattr(obj, "status", None) is None:
                obj.status = "open"
            if isinstance(obj, SkillRequest) and getattr(obj, "status", None) is None:
                obj.status = "pending"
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
            val = InMemoryModerationSession._resolve_operand(row, inner)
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
            left = InMemoryModerationSession._resolve_operand(row, expr.left)
            right = InMemoryModerationSession._resolve_operand(row, expr.right)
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
            elif op is operators.in_op:
                if left not in (right or ()):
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
def mod_env() -> Generator[tuple[TestClient, InMemoryModerationSession], None, None]:
    auth_rate_limiter.reset()
    fake_db = InMemoryModerationSession()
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

    def _override_db() -> Generator[InMemoryModerationSession, None, None]:
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, fake_db
    app.dependency_overrides.clear()
    get_settings.cache_clear()


def _register_verify(
    client: TestClient,
    fake_db: InMemoryModerationSession,
    *,
    email: str,
    full_name: str,
    username: str,
    role: str = "member",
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
    user.role = role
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


def test_review_constraints_and_average_rating_threshold(
    mod_env: tuple[TestClient, InMemoryModerationSession],
) -> None:
    client, fake_db = mod_env
    alice = _register_verify(
        client, fake_db, email="alice@example.com", full_name="Alice", username="alice_r"
    )
    bob = _register_verify(
        client, fake_db, email="bob@example.com", full_name="Bob", username="bob_r"
    )
    carol = _register_verify(
        client, fake_db, email="carol@example.com", full_name="Carol", username="carol_r"
    )
    dave = _register_verify(
        client, fake_db, email="dave@example.com", full_name="Dave", username="dave_r"
    )
    outsider = _register_verify(
        client, fake_db, email="out@example.com", full_name="Out", username="out_r"
    )

    now = datetime.now(UTC)
    open_proj = Project(
        id=uuid.uuid4(),
        owner_id=alice.id,
        title="Open Project",
        slug="open-project",
        summary="Still active",
        description="Not completed yet.",
        category="Web App",
        status="in_progress",
    )
    done_proj = Project(
        id=uuid.uuid4(),
        owner_id=alice.id,
        title="Done Project",
        slug="done-project",
        summary="Shipped",
        description="Completed within 30 days.",
        category="Web App",
        status="completed",
        completed_at=now - timedelta(days=2),
    )
    old_proj = Project(
        id=uuid.uuid4(),
        owner_id=alice.id,
        title="Old Project",
        slug="old-project",
        summary="Old shipped",
        description="Past 30-day review window.",
        category="Web App",
        status="completed",
        completed_at=now - timedelta(days=40),
    )
    fake_db.tables[Project].extend([open_proj, done_proj, old_proj])
    for member in (bob, carol, dave):
        fake_db.tables[Membership].append(
            Membership(id=uuid.uuid4(), project_id=done_proj.id, user_id=member.id, is_owner=False)
        )
    fake_db.tables[Membership].append(
        Membership(id=uuid.uuid4(), project_id=old_proj.id, user_id=bob.id, is_owner=False)
    )

    _login(client, "alice@example.com")

    # Cannot review on open project
    assert (
        client.post(
            f"/api/v1/workspace/{open_proj.id}/reviews",
            json={"reviewee_id": str(bob.id), "rating": 5},
            headers={"Origin": ORIGIN},
        ).status_code
        == 409
    )
    # Cannot review past 30-day window
    assert (
        client.post(
            f"/api/v1/workspace/{old_proj.id}/reviews",
            json={"reviewee_id": str(bob.id), "rating": 5},
            headers={"Origin": ORIGIN},
        ).status_code
        == 409
    )
    # Cannot review self
    assert (
        client.post(
            f"/api/v1/workspace/{done_proj.id}/reviews",
            json={"reviewee_id": str(alice.id), "rating": 5},
            headers={"Origin": ORIGIN},
        ).status_code
        == 422
    )
    # Cannot review non-member
    assert (
        client.post(
            f"/api/v1/workspace/{done_proj.id}/reviews",
            json={"reviewee_id": str(outsider.id), "rating": 5},
            headers={"Origin": ORIGIN},
        ).status_code
        == 404
    )

    # First valid review: Bob reviews Alice (5) -> avg hidden (< 3 reviews)
    _login(client, "bob@example.com")
    r1 = client.post(
        f"/api/v1/workspace/{done_proj.id}/reviews",
        json={"reviewee_id": str(alice.id), "rating": 5, "comment": "Great lead!"},
        headers={"Origin": ORIGIN},
    )
    assert r1.status_code == 201, r1.text
    # Duplicate review rejected
    assert (
        client.post(
            f"/api/v1/workspace/{done_proj.id}/reviews",
            json={"reviewee_id": str(alice.id), "rating": 4},
            headers={"Origin": ORIGIN},
        ).status_code
        == 409
    )

    # Check outsider cannot review
    _login(client, "out@example.com")
    assert (
        client.post(
            f"/api/v1/workspace/{done_proj.id}/reviews",
            json={"reviewee_id": str(alice.id), "rating": 1},
            headers={"Origin": ORIGIN},
        ).status_code
        == 403
    )

    # 1 review -> average_rating is None
    pub1 = client.get("/api/v1/people/alice_r/reviews").json()
    assert pub1["review_count"] == 1
    assert pub1["average_rating"] is None

    # Carol reviews Alice (4) -> still 2 reviews (< 3)
    _login(client, "carol@example.com")
    assert (
        client.post(
            f"/api/v1/workspace/{done_proj.id}/reviews",
            json={"reviewee_id": str(alice.id), "rating": 4},
            headers={"Origin": ORIGIN},
        ).status_code
        == 201
    )
    assert client.get("/api/v1/people/alice_r/reviews").json()["average_rating"] is None

    # Dave reviews Alice (3) -> now 3 reviews -> avg = 4.0 shown
    _login(client, "dave@example.com")
    assert (
        client.post(
            f"/api/v1/workspace/{done_proj.id}/reviews",
            json={"reviewee_id": str(alice.id), "rating": 3},
            headers={"Origin": ORIGIN},
        ).status_code
        == 201
    )
    pub3 = client.get("/api/v1/people/alice_r/reviews").json()
    assert pub3["review_count"] == 3
    assert pub3["average_rating"] == 4.0


def test_admin_endpoints_reject_non_admins_and_moderation_flow(
    mod_env: tuple[TestClient, InMemoryModerationSession],
) -> None:
    client, fake_db = mod_env
    admin = _register_verify(
        client,
        fake_db,
        email="admin@example.com",
        full_name="Admin User",
        username="admin_u",
        role="admin",
    )
    alice = _register_verify(
        client, fake_db, email="alice2@example.com", full_name="Alice", username="alice2"
    )
    bob = _register_verify(
        client, fake_db, email="bob2@example.com", full_name="Bob", username="bob2"
    )

    project = Project(
        id=uuid.uuid4(),
        owner_id=bob.id,
        title="Spam Project",
        slug="spam-project",
        summary="Spam summary",
        description="Spam description.",
        category="Web App",
        status="open",
        published_at=datetime.now(UTC),
        created_at=datetime.now(UTC),
    )
    review = Review(
        id=uuid.uuid4(),
        project_id=project.id,
        reviewer_id=bob.id,
        reviewee_id=alice.id,
        rating=1,
        comment="Abusive review text",
        created_at=datetime.now(UTC),
    )
    fake_db.tables[Project].append(project)
    fake_db.tables[Review].append(review)

    # Non-admin rejected on ALL admin endpoints
    _login(client, "alice2@example.com")
    for path in (
        "/api/v1/admin/overview",
        "/api/v1/admin/reports",
        "/api/v1/admin/users",
        "/api/v1/admin/projects",
        "/api/v1/admin/skills",
        "/api/v1/admin/audit-logs",
    ):
        assert client.get(path).status_code == 403, path

    # Alice reports abusive review -> confirmation + duplicate blocked
    rep_resp = client.post(
        "/api/v1/reports",
        json={
            "target_type": "review",
            "target_id": str(review.id),
            "reason": "harassment",
            "details": "Contains personal attacks.",
        },
        headers={"Origin": ORIGIN},
    )
    assert rep_resp.status_code == 201, rep_resp.text
    report_id = rep_resp.json()["id"]
    assert (
        client.post(
            "/api/v1/reports",
            json={"target_type": "review", "target_id": str(review.id), "reason": "spam"},
            headers={"Origin": ORIGIN},
        ).status_code
        == 409
    )

    # Alice also reports Bob's spam project
    proj_rep = client.post(
        "/api/v1/reports",
        json={"target_type": "project", "target_id": str(project.id), "reason": "spam"},
        headers={"Origin": ORIGIN},
    )
    assert proj_rep.status_code == 201
    proj_report_id = proj_rep.json()["id"]

    # Bob reports Alice's user profile -> we'll test deactivate_user revokes sessions
    _login(client, "bob2@example.com")
    bob_sess_count = len(fake_db.tables[RefreshSession])
    assert bob_sess_count >= 1
    user_rep = client.post(
        "/api/v1/reports",
        json={"target_type": "user", "target_id": str(bob.id), "reason": "spam"},
        headers={"Origin": ORIGIN},
    )
    assert user_rep.status_code == 422  # cannot report self

    _login(client, "alice2@example.com")
    bob_user_rep = client.post(
        "/api/v1/reports",
        json={"target_type": "user", "target_id": str(bob.id), "reason": "spam"},
        headers={"Origin": ORIGIN},
    )
    assert bob_user_rep.status_code == 201
    bob_user_report_id = bob_user_rep.json()["id"]

    # Admin resolves all 3 reports
    _login(client, "admin@example.com")
    overview = client.get("/api/v1/admin/overview")
    assert overview.status_code == 200
    assert overview.json()["open_reports"] == 3
    assert len(overview.json()["weekly_signups"]) == 8

    # 1. Hide abusive review
    hide_resp = client.post(
        f"/api/v1/admin/reports/{report_id}/action",
        json={"action": "hide_content", "reason": "Violates community guidelines."},
        headers={"Origin": ORIGIN},
    )
    assert hide_resp.status_code == 200, hide_resp.text
    assert review.hidden_at is not None
    assert client.get("/api/v1/people/alice2/reviews").json()["review_count"] == 0

    # 2. Deactivate spam project
    proj_action = client.post(
        f"/api/v1/admin/reports/{proj_report_id}/action",
        json={"action": "deactivate_project", "reason": "Confirmed spam listing."},
        headers={"Origin": ORIGIN},
    )
    assert proj_action.status_code == 200
    assert project.deleted_at is not None
    assert project.status == "archived"

    # 3. Deactivate Bob -> revokes sessions & blocks login with clear message
    deact = client.post(
        f"/api/v1/admin/reports/{bob_user_report_id}/action",
        json={"action": "deactivate_user", "reason": "Repeated spam abuse."},
        headers={"Origin": ORIGIN},
    )
    assert deact.status_code == 200
    assert bob.is_active is False
    bob_sessions = [s for s in fake_db.tables[RefreshSession] if s.user_id == bob.id]
    assert all(s.revoked_at is not None for s in bob_sessions)

    # Every moderation action is audit-logged with reason
    mod_logs = [a for a in fake_db.tables[AuditLog] if a.action.startswith("moderation.")]
    assert len(mod_logs) == 3
    assert all(log.actor_id == admin.id and log.metadata_json.get("reason") for log in mod_logs)

    # Reporter received outcome notifications
    outcome_notifs = [
        n
        for n in fake_db.tables[Notification]
        if n.user_id == alice.id and n.type == "report.outcome"
    ]
    assert len(outcome_notifs) >= 3

    # Deactivated user gets clear 403 message at login
    client.cookies.clear()
    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "bob2@example.com", "password": "StrongPass123!"},
        headers={"Origin": ORIGIN},
    )
    assert blocked_login.status_code == 403
    assert "deactivated" in blocked_login.json()["error"]["message"].lower()


def test_admin_skills_catalog_merge_and_skill_request_review(
    mod_env: tuple[TestClient, InMemoryModerationSession],
) -> None:
    client, fake_db = mod_env
    _register_verify(
        client,
        fake_db,
        email="admin_s@example.com",
        full_name="Admin S",
        username="admin_s",
        role="admin",
    )
    member = _register_verify(
        client,
        fake_db,
        email="member_s@example.com",
        full_name="Member S",
        username="member_s",
    )

    s_src = Skill(
        id=uuid.uuid4(), name="ReactJS", slug="reactjs", category="frontend", is_active=True
    )
    s_dst = Skill(id=uuid.uuid4(), name="React", slug="react", category="frontend", is_active=True)
    fake_db.tables[Skill].extend([s_src, s_dst])
    fake_db.tables[UserSkill].append(
        UserSkill(id=uuid.uuid4(), user_id=member.id, skill_id=s_src.id, proficiency=4)
    )
    sr = SkillRequest(
        id=uuid.uuid4(),
        requester_id=member.id,
        name="Bun",
        category="backend",
        notes="JS runtime",
        status="pending",
        created_at=datetime.now(UTC),
    )
    fake_db.tables[SkillRequest].append(sr)

    _login(client, "admin_s@example.com")

    # Merge duplicate skill -> migrates UserSkill, creates alias, deactivates source
    merge_resp = client.post(
        "/api/v1/admin/skills/merge",
        json={
            "source_skill_id": str(s_src.id),
            "target_skill_id": str(s_dst.id),
            "reason": "Duplicate entry",
        },
        headers={"Origin": ORIGIN},
    )
    assert merge_resp.status_code == 200, merge_resp.text
    assert s_src.is_active is False
    assert fake_db.tables[UserSkill][0].skill_id == s_dst.id
    assert "ReactJS" in merge_resp.json()["aliases"]

    # Approve skill request -> adds Skill and notifies requester
    rev_resp = client.post(
        f"/api/v1/admin/skill-requests/{sr.id}/review",
        json={"decision": "approve", "reason": "Popular runtime"},
        headers={"Origin": ORIGIN},
    )
    assert rev_resp.status_code == 200
    assert rev_resp.json()["status"] == "approved"
    assert any(s.name == "Bun" for s in fake_db.tables[Skill])
    assert any(n.user_id == member.id for n in fake_db.tables[Notification])

    # Create + update skill works & audit log contains all actions
    created = client.post(
        "/api/v1/admin/skills",
        json={"name": "Zig", "category": "backend", "aliases": ["ziglang"]},
        headers={"Origin": ORIGIN},
    )
    assert created.status_code == 201
    patched = client.patch(
        f"/api/v1/admin/skills/{created.json()['id']}",
        json={"name": "Zig Lang"},
        headers={"Origin": ORIGIN},
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Zig Lang"

    audit = client.get("/api/v1/admin/audit-logs")
    assert audit.status_code == 200
    actions = {item["action"] for item in audit.json()["items"]}
    assert {
        "admin.skills_merged",
        "admin.skill_request_approved",
        "admin.skill_created",
        "admin.skill_updated",
    }.issubset(actions)
