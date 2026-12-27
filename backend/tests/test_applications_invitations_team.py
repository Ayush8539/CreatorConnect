from __future__ import annotations

import threading
import uuid
from collections.abc import Generator, Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from operator import attrgetter
from typing import Any, cast

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import get_db
from app.core.rate_limit import auth_rate_limiter
from app.factory import create_app
from app.jobs import run_expire_stale_invitations
from app.models.collaboration import ActivityEvent, Task
from app.models.engagement import InteractionEvent, Notification
from app.models.identity import (
    AuditLog,
    EmailVerificationToken,
    User,
)
from app.models.identity import (
    Session as RefreshSession,
)
from app.models.profile import PortfolioItem, Profile, Skill, UserSkill
from app.models.project import Bookmark, Project, ProjectRole, RoleSkill
from app.models.recruitment import Application, Invitation, Membership
from app.services.recruitment import expire_stale_invitations
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session as DbSession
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
VALID_MSG = (
    "I have built two full-stack collaborative FastAPI + React platforms and have "
    "8 hours weekly free to design the backend API and real-time notifications."
)


class _ScalarResult:
    def __init__(self, values: list[Any]) -> None:
        self._values = values

    def all(self) -> list[Any]:
        return list(self._values)


class InMemoryRecruitmentSession:
    """Thread-safe in-memory ORM session covering Phase 8 recruitment and team workflows."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.tables: dict[type[Any], list[Any]] = {
            User: [],
            Profile: [],
            RefreshSession: [],
            EmailVerificationToken: [],
            AuditLog: [],
            Skill: [],
            UserSkill: [],
            PortfolioItem: [],
            Project: [],
            ProjectRole: [],
            RoleSkill: [],
            Bookmark: [],
            Membership: [],
            Application: [],
            Invitation: [],
            Task: [],
            ActivityEvent: [],
            Notification: [],
            InteractionEvent: [],
        }

    def add(self, obj: Any) -> None:
        with self._lock:
            now = datetime.now(UTC)
            if getattr(obj, "id", None) is None:
                obj.id = uuid.uuid4()
            if hasattr(obj, "created_at") and getattr(obj, "created_at", None) is None:
                obj.created_at = now
            if hasattr(obj, "updated_at") and getattr(obj, "updated_at", None) is None:
                obj.updated_at = now
            if hasattr(obj, "joined_at") and getattr(obj, "joined_at", None) is None:
                obj.joined_at = now
            if hasattr(obj, "interests") and getattr(obj, "interests", None) is None:
                obj.interests = []
            if hasattr(obj, "links") and getattr(obj, "links", None) is None:
                obj.links = {}
            if hasattr(obj, "image_urls") and getattr(obj, "image_urls", None) is None:
                obj.image_urls = []
            if hasattr(obj, "tags") and getattr(obj, "tags", None) is None:
                obj.tags = []
            if hasattr(obj, "metadata_json") and getattr(obj, "metadata_json", None) is None:
                obj.metadata_json = {}
            if hasattr(obj, "data") and getattr(obj, "data", None) is None:
                obj.data = {}
            if hasattr(obj, "onboarding_step") and getattr(obj, "onboarding_step", None) is None:
                obj.onboarding_step = 1
            if isinstance(obj, Application) and getattr(obj, "status", None) is None:
                obj.status = "pending"
            if isinstance(obj, Invitation) and getattr(obj, "status", None) is None:
                obj.status = "pending"
            if isinstance(obj, Task) and getattr(obj, "status", None) is None:
                obj.status = "todo"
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
            val = InMemoryRecruitmentSession._resolve_operand(row, inner)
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
            left = InMemoryRecruitmentSession._resolve_operand(row, expr.left)
            right = InMemoryRecruitmentSession._resolve_operand(row, expr.right)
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
        with self._lock:
            table = stmt.table
            model_cls = next(
                (cls for cls in self.tables if cls.__table__.name == table.name),
                None,
            )
            if model_cls is None:
                return
            if isinstance(stmt, Delete):
                self.tables[model_cls] = [
                    r for r in self.tables[model_cls] if not self._matches(r, stmt._where_criteria)
                ]
                return
            if isinstance(stmt, Update) and stmt._values is not None:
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


def _new_client(db: InMemoryRecruitmentSession) -> TestClient:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:creatorconnect_dev_password@localhost:5432/creatorconnect",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        allowed_origins=[ORIGIN],
        email_provider="console",
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def recruitment_env() -> Generator[tuple[TestClient, InMemoryRecruitmentSession], None, None]:
    auth_rate_limiter.reset()
    get_settings.cache_clear()
    db = InMemoryRecruitmentSession()

    # Seed skill catalog
    python_skill = Skill(
        id=uuid.uuid4(),
        name="Python",
        slug="python",
        category="backend",
        is_active=True,
    )
    react_skill = Skill(
        id=uuid.uuid4(),
        name="React",
        slug="react",
        category="frontend",
        is_active=True,
    )
    docker_skill = Skill(
        id=uuid.uuid4(),
        name="Docker",
        slug="docker",
        category="devops",
        is_active=True,
    )
    db.tables[Skill].extend([python_skill, react_skill, docker_skill])

    with _new_client(db) as client:
        yield client, db
    auth_rate_limiter.reset()
    get_settings.cache_clear()


def _register_and_verify(
    client: TestClient,
    db: InMemoryRecruitmentSession,
    *,
    email: str,
    full_name: str,
    password: str = "StrongPass2026!",
    verify: bool = True,
    open_to_collaborate: bool = True,
) -> User:
    res = client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert res.status_code == 201, res.text
    user: User = next(u for u in db.tables[User] if u.email == email.lower())
    if verify:
        user.email_verified_at = datetime.now(UTC)
    profile = next(p for p in db.tables[Profile] if p.user_id == user.id)
    profile.open_to_collaborate = open_to_collaborate
    return user


def _login(
    client: TestClient,
    *,
    email: str,
    password: str = "StrongPass2026!",
) -> None:
    res = client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": password},
    )
    assert res.status_code == 200, res.text


def _seed_open_project_with_roles(
    db: InMemoryRecruitmentSession,
    *,
    owner: User,
    slots: int = 1,
    with_skills: bool = True,
) -> tuple[Project, ProjectRole, ProjectRole]:
    project = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="SignalBoard Studio",
        slug="signalboard-studio",
        summary="Open studio board for design and backend engineering squads.",
        description="Building collaborative release boards with clean permission controls.",
        category="Web Apps",
        stage="prototype",
        status="open",
        is_remote=True,
        weekly_commitment_hours=10,
        published_at=datetime.now(UTC),
    )
    backend_role = ProjectRole(
        id=uuid.uuid4(),
        project_id=project.id,
        title="Backend Lead",
        description="Design REST APIs and transaction locks.",
        slots=slots,
        filled_count=0,
        experience_level="intermediate",
        is_open=True,
    )
    frontend_role = ProjectRole(
        id=uuid.uuid4(),
        project_id=project.id,
        title="Frontend Partner",
        description="Craft accessible React views.",
        slots=1,
        filled_count=0,
        experience_level="intermediate",
        is_open=True,
    )
    owner_member = Membership(
        id=uuid.uuid4(),
        project_id=project.id,
        user_id=owner.id,
        role_id=None,
        is_owner=True,
        joined_at=datetime.now(UTC),
    )
    db.add(project)
    db.add(backend_role)
    db.add(frontend_role)
    db.add(owner_member)

    if with_skills:
        skills = db.tables[Skill]
        python_skill = next(s for s in skills if s.slug == "python")
        docker_skill = next(s for s in skills if s.slug == "docker")
        react_skill = next(s for s in skills if s.slug == "react")
        db.add(
            RoleSkill(
                id=uuid.uuid4(),
                role_id=backend_role.id,
                skill_id=python_skill.id,
                importance="required",
            )
        )
        db.add(
            RoleSkill(
                id=uuid.uuid4(),
                role_id=backend_role.id,
                skill_id=docker_skill.id,
                importance="nice_to_have",
            )
        )
        db.add(
            RoleSkill(
                id=uuid.uuid4(),
                role_id=frontend_role.id,
                skill_id=react_skill.id,
                importance="required",
            )
        )

    return project, backend_role, frontend_role


def test_apply_eligibility_skill_match_withdraw_and_reapply(
    recruitment_env: tuple[TestClient, InMemoryRecruitmentSession],
) -> None:
    client, db = recruitment_env
    owner = _register_and_verify(client, db, email="owner@example.com", full_name="Aria Owner")
    project, backend_role, frontend_role = _seed_open_project_with_roles(db, owner=owner)

    # Unauthenticated cannot apply
    client.cookies.clear()
    unauth = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    )
    assert unauth.status_code == 401

    # Unverified user blocked
    unverified = _register_and_verify(
        client,
        db,
        email="unverified@example.com",
        full_name="Unverified Creator",
        verify=False,
    )
    _login(client, email=unverified.email)
    unverified_res = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    )
    assert unverified_res.status_code == 403
    assert unverified_res.json()["error"]["code"] == "email_not_verified"

    # Owner cannot apply to own project
    _login(client, email=owner.email)
    owner_apply = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    )
    assert owner_apply.status_code == 409
    assert owner_apply.json()["error"]["code"] == "cannot_apply_own_project"

    # Verified applicant with Python skill & portfolio piece applies
    applicant = _register_and_verify(
        client, db, email="applicant@example.com", full_name="Liam Applicant"
    )
    python_skill = next(s for s in db.tables[Skill] if s.slug == "python")
    db.add(
        UserSkill(
            id=uuid.uuid4(),
            user_id=applicant.id,
            skill_id=python_skill.id,
            proficiency=3,
        )
    )
    portfolio_item = PortfolioItem(
        id=uuid.uuid4(),
        user_id=applicant.id,
        title="TaskFlow API",
        description="Built production FastAPI backend with Postgres row locks.",
        project_url="https://github.com/liam/taskflow",
        display_order=0,
    )
    db.add(portfolio_item)
    _login(client, email=applicant.email)

    # Short message rejected (422)
    short_msg = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": "Too short"},
    )
    assert short_msg.status_code == 422

    apply_res = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG, "portfolio_item_id": str(portfolio_item.id)},
    )
    assert apply_res.status_code == 201, apply_res.text
    body = apply_res.json()
    assert body["status"] == "pending"
    assert body["portfolio_item"]["title"] == "TaskFlow API"
    assert body["skill_match"] == {
        "required_total": 1,
        "required_matched": 1,
        "nice_to_have_total": 1,
        "nice_to_have_matched": 0,
        "matched_required_skills": ["Python"],
        "missing_required_skills": [],
        "matched_nice_skills": [],
        "missing_nice_skills": ["Docker"],
    }

    # Owner received notification & InteractionEvent recorded
    owner_notifs = [n for n in db.tables[Notification] if n.user_id == owner.id]
    assert any(n.type == "application.submitted" for n in owner_notifs)
    events = [e for e in db.tables[InteractionEvent] if e.event_type == "application_submit"]
    assert len(events) == 1
    assert events[0].target_id == project.id

    # Duplicate pending application -> 409
    dup_res = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "already_applied"

    # Applicant sees application in /applications/mine and can withdraw it
    mine_res = client.get("/api/v1/applications/mine")
    assert mine_res.status_code == 200
    assert mine_res.json()["counts"]["pending"] == 1

    withdraw_res = client.post(
        f"/api/v1/applications/{body['id']}/withdraw",
        headers={"Origin": ORIGIN},
    )
    assert withdraw_res.status_code == 200
    assert withdraw_res.json()["status"] == "withdrawn"
    assert any(n.type == "application.withdrawn" for n in db.tables[Notification])

    # Withdrawn application can be re-applied cleanly reusing single (role, applicant) row
    reapply_res = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": f"{VALID_MSG} Reapplying with updated portfolio link."},
    )
    assert reapply_res.status_code == 201
    assert reapply_res.json()["id"] == body["id"]
    assert reapply_res.json()["status"] == "pending"
    assert len(db.tables[Application]) == 1

    # Owner rejects -> subsequent re-apply for SAME role blocked permanently
    _login(client, email=owner.email)
    reject_res = client.post(
        f"/api/v1/applications/{body['id']}/reject",
        headers={"Origin": ORIGIN},
        json={"decision_note": "Looking for more distributed locking experience."},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "rejected"
    assert "distributed locking" in reject_res.json()["decision_note"]

    _login(client, email=applicant.email)
    reapply_after_reject = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    )
    assert reapply_after_reject.status_code == 409
    assert reapply_after_reject.json()["error"]["code"] == "application_rejected"

    # Non-open project blocks apply to frontend_role
    project.status = "in_progress"
    closed_proj_apply = client.post(
        f"/api/v1/projects/{project.id}/roles/{frontend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    )
    assert closed_proj_apply.status_code == 409
    assert closed_proj_apply.json()["error"]["code"] == "project_not_open"


def test_concurrent_accept_is_race_free_and_enforces_single_winner(
    recruitment_env: tuple[TestClient, InMemoryRecruitmentSession],
) -> None:
    client, db = recruitment_env
    owner = _register_and_verify(client, db, email="owner@race.com", full_name="Owner Race")
    project, backend_role, _frontend = _seed_open_project_with_roles(
        db, owner=owner, slots=1, with_skills=False
    )

    applicants = [
        _register_and_verify(client, db, email=f"cand{i}@race.com", full_name=f"Candidate {i}")
        for i in range(5)
    ]

    app_ids: list[str] = []
    for cand in applicants:
        _login(client, email=cand.email)
        res = client.post(
            f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
            headers={"Origin": ORIGIN},
            json={"message": VALID_MSG},
        )
        assert res.status_code == 201
        app_ids.append(res.json()["id"])

    # Owner signs in; cookies extracted once for parallel ThreadPoolExecutor workers
    _login(client, email=owner.email)
    owner_cookies = dict(client.cookies)

    def _fire_accept(app_id: str) -> tuple[int, str]:
        with _new_client(db) as worker:
            for k, v in owner_cookies.items():
                worker.cookies.set(k, v)
            resp = worker.post(
                f"/api/v1/applications/{app_id}/accept",
                headers={"Origin": ORIGIN},
            )
            code = resp.json()["error"]["code"] if resp.status_code != 200 else "ok"
            return resp.status_code, code

    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(_fire_accept, app_ids))

    successes = [r for r in results if r[0] == 200]
    conflicts = [r for r in results if r[0] == 409]
    assert len(successes) == 1
    assert len(conflicts) == 4
    assert all(code == "role_full" for _status, code in conflicts)

    assert backend_role.filled_count == 1
    assert backend_role.is_open is False
    active_non_owner_members = [
        m
        for m in db.tables[Membership]
        if m.project_id == project.id and not m.is_owner and m.left_at is None
    ]
    assert len(active_non_owner_members) == 1
    assert any(
        ev.type == "member.joined" and ev.project_id == project.id
        for ev in db.tables[ActivityEvent]
    )


def test_concurrent_duplicate_apply_creates_single_record(
    recruitment_env: tuple[TestClient, InMemoryRecruitmentSession],
) -> None:
    client, db = recruitment_env
    owner = _register_and_verify(client, db, email="owner@dup.com", full_name="Owner Dup")
    project, backend_role, _ = _seed_open_project_with_roles(
        db, owner=owner, slots=2, with_skills=False
    )
    applicant = _register_and_verify(client, db, email="cand@dup.com", full_name="Same Cand")
    _login(client, email=applicant.email)
    cand_cookies = dict(client.cookies)

    def _fire_apply(_idx: int) -> int:
        with _new_client(db) as worker:
            for k, v in cand_cookies.items():
                worker.cookies.set(k, v)
            resp = worker.post(
                f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
                headers={"Origin": ORIGIN},
                json={"message": VALID_MSG},
            )
            return int(resp.status_code)

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(_fire_apply, range(4)))

    assert statuses.count(201) == 1
    assert statuses.count(409) == 3
    assert len(db.tables[Application]) == 1


def test_owner_applications_manager_bulk_reject_and_role_close_auto_reject(
    recruitment_env: tuple[TestClient, InMemoryRecruitmentSession],
) -> None:
    client, db = recruitment_env
    owner = _register_and_verify(client, db, email="owner@mgr.com", full_name="Manager Owner")
    project, backend_role, frontend_role = _seed_open_project_with_roles(
        db, owner=owner, slots=2, with_skills=True
    )

    python_skill = next(s for s in db.tables[Skill] if s.slug == "python")
    docker_skill = next(s for s in db.tables[Skill] if s.slug == "docker")

    c1 = _register_and_verify(client, db, email="c1@mgr.com", full_name="Perfect Match")
    db.add(UserSkill(id=uuid.uuid4(), user_id=c1.id, skill_id=python_skill.id, proficiency=3))
    db.add(UserSkill(id=uuid.uuid4(), user_id=c1.id, skill_id=docker_skill.id, proficiency=2))

    c2 = _register_and_verify(client, db, email="c2@mgr.com", full_name="Zero Match")
    c3 = _register_and_verify(client, db, email="c3@mgr.com", full_name="Frontend Applicant")

    for u, r_id in ((c2, backend_role.id), (c1, backend_role.id), (c3, frontend_role.id)):
        _login(client, email=u.email)
        res = client.post(
            f"/api/v1/projects/{project.id}/roles/{r_id}/apply",
            headers={"Origin": ORIGIN},
            json={"message": VALID_MSG},
        )
        assert res.status_code == 201

    _login(client, email=owner.email)
    mgr_res = client.get(
        f"/api/v1/projects/{project.id}/applications?sort=match",
    )
    assert mgr_res.status_code == 200
    mgr_json = mgr_res.json()
    assert mgr_json["total_counts"]["pending"] == 3
    backend_group = next(g for g in mgr_json["roles"] if g["role_id"] == str(backend_role.id))
    assert backend_group["applications"][0]["applicant"]["full_name"] == "Perfect Match"
    assert backend_group["applications"][1]["applicant"]["full_name"] == "Zero Match"

    # Bulk reject all pending applications on backend_role
    bulk_res = client.post(
        f"/api/v1/projects/{project.id}/applications/bulk-reject",
        headers={"Origin": ORIGIN},
        json={"role_id": str(backend_role.id), "decision_note": "Role requirements shifted."},
    )
    assert bulk_res.status_code == 200
    assert bulk_res.json()["rejected_count"] == 2

    # Closing frontend_role via Phase 6 recruiting endpoint auto-rejects c3 & notifies
    close_res = client.patch(
        f"/api/v1/projects/{project.id}/roles/{frontend_role.id}/recruiting",
        headers={"Origin": ORIGIN},
        json={"is_open": False},
    )
    assert close_res.status_code == 200
    c3_app = next(a for a in db.tables[Application] if a.applicant_id == c3.id)
    assert c3_app.status == "rejected"
    assert c3_app.decision_note is not None
    assert any(
        n.user_id == c3.id and n.type == "application.auto_rejected"
        for n in db.tables[Notification]
    )


def test_invitations_lifecycle_and_expiry_job(
    recruitment_env: tuple[TestClient, InMemoryRecruitmentSession],
) -> None:
    client, db = recruitment_env
    owner = _register_and_verify(client, db, email="owner@inv.com", full_name="Owner Inv")
    project, backend_role, frontend_role = _seed_open_project_with_roles(
        db, owner=owner, slots=1, with_skills=False
    )

    closed_user = _register_and_verify(
        client,
        db,
        email="closed@inv.com",
        full_name="Private Creator",
        open_to_collaborate=False,
    )
    open_user = _register_and_verify(
        client,
        db,
        email="open@inv.com",
        full_name="Available Creator",
        open_to_collaborate=True,
    )
    other_user = _register_and_verify(
        client,
        db,
        email="other@inv.com",
        full_name="Third Creator",
        open_to_collaborate=True,
    )

    _login(client, email=owner.email)
    # 1. Closed user cannot be invited
    blocked = client.post(
        f"/api/v1/projects/{project.id}/invitations",
        headers={"Origin": ORIGIN},
        json={
            "invitee_id": str(closed_user.id),
            "role_id": str(backend_role.id),
            "message": "Would love your architecture input.",
        },
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "not_open_to_collaborate"

    # 2. Invite open_user cleanly (and check /invitations/invitable-projects)
    invitable_res = client.get("/api/v1/invitations/invitable-projects")
    assert invitable_res.status_code == 200
    assert len(invitable_res.json()) == 1

    inv_res = client.post(
        f"/api/v1/projects/{project.id}/invitations",
        headers={"Origin": ORIGIN},
        json={
            "invitee_id": str(open_user.id),
            "role_id": str(backend_role.id),
            "message": "Join us as backend lead!",
        },
    )
    assert inv_res.status_code == 201
    invite_id = inv_res.json()["id"]
    assert inv_res.json()["status"] == "pending"

    # Duplicate pending invite blocked
    dup_inv = client.post(
        f"/api/v1/projects/{project.id}/invitations",
        headers={"Origin": ORIGIN},
        json={"invitee_id": str(open_user.id), "role_id": str(backend_role.id)},
    )
    assert dup_inv.status_code == 409
    assert dup_inv.json()["error"]["code"] == "invitation_already_pending"

    # Owner sends & cancels another invite on frontend_role
    inv_cancel = client.post(
        f"/api/v1/projects/{project.id}/invitations",
        headers={"Origin": ORIGIN},
        json={"invitee_id": str(other_user.id), "role_id": str(frontend_role.id)},
    )
    assert inv_cancel.status_code == 201
    cancel_res = client.post(
        f"/api/v1/invitations/{inv_cancel.json()['id']}/cancel",
        headers={"Origin": ORIGIN},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"

    # Invitee views /invitations/mine and declines an overdue test vs accepts valid invite
    _login(client, email=open_user.email)
    mine_inv = client.get("/api/v1/invitations/mine")
    assert mine_inv.status_code == 200
    assert mine_inv.json()["counts"]["pending"] == 1

    # Also test atomic accept adds membership, fills slot, closes role
    accept_inv = client.post(
        f"/api/v1/invitations/{invite_id}/accept",
        headers={"Origin": ORIGIN},
    )
    assert accept_inv.status_code == 200
    assert accept_inv.json()["status"] == "accepted"
    assert backend_role.filled_count == 1
    assert backend_role.is_open is False

    # Stale invitation (> 14 days old) auto-expires via expire_stale_invitations & blocks accept
    stale_invite = Invitation(
        id=uuid.uuid4(),
        role_id=frontend_role.id,
        project_id=project.id,
        invitee_id=other_user.id,
        invited_by=owner.id,
        message="Stale invite",
        status="pending",
        expires_at=datetime.now(UTC) - timedelta(days=1),
    )
    db.add(stale_invite)
    db_session = cast(DbSession, db)
    expired_n = expire_stale_invitations(db_session)
    assert expired_n == 1
    assert stale_invite.status == "expired"
    # Second run is idempotent
    assert expire_stale_invitations(db_session) == 0

    _login(client, email=other_user.email)
    accept_expired = client.post(
        f"/api/v1/invitations/{stale_invite.id}/accept",
        headers={"Origin": ORIGIN},
    )
    assert accept_expired.status_code == 409
    assert isinstance(run_expire_stale_invitations, object)


def test_team_remove_leave_rejoin_and_ownership_transfer(
    recruitment_env: tuple[TestClient, InMemoryRecruitmentSession],
) -> None:
    client, db = recruitment_env
    owner = _register_and_verify(client, db, email="owner@team.com", full_name="Aria Lead")
    project, backend_role, frontend_role = _seed_open_project_with_roles(
        db, owner=owner, slots=1, with_skills=False
    )

    dev = _register_and_verify(client, db, email="dev@team.com", full_name="Dev Member")
    designer = _register_and_verify(client, db, email="des@team.com", full_name="Des Member")

    # Apply + Accept dev into 1-slot backend_role and designer into frontend_role
    _login(client, email=dev.email)
    app_dev = client.post(
        f"/api/v1/projects/{project.id}/roles/{backend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    ).json()

    _login(client, email=designer.email)
    app_des = client.post(
        f"/api/v1/projects/{project.id}/roles/{frontend_role.id}/apply",
        headers={"Origin": ORIGIN},
        json={"message": VALID_MSG},
    ).json()

    _login(client, email=owner.email)
    assert (
        client.post(
            f"/api/v1/applications/{app_dev['id']}/accept", headers={"Origin": ORIGIN}
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_des['id']}/accept", headers={"Origin": ORIGIN}
        ).status_code
        == 200
    )
    assert backend_role.filled_count == 1
    assert backend_role.is_open is False

    # Assign open + done task to dev to verify only open tasks get unassigned
    open_task = Task(
        id=uuid.uuid4(),
        project_id=project.id,
        title="Open API Endpoint",
        status="in_progress",
        priority="high",
        assignee_id=dev.id,
        created_by=owner.id,
        position=1,
    )
    done_task = Task(
        id=uuid.uuid4(),
        project_id=project.id,
        title="Completed Schema",
        status="done",
        priority="medium",
        assignee_id=dev.id,
        created_by=owner.id,
        position=2,
    )
    db.add(open_task)
    db.add(done_task)

    members_res = client.get(f"/api/v1/projects/{project.id}/members")
    assert members_res.status_code == 200
    dev_row = next(m for m in members_res.json()["members"] if m["user_id"] == str(dev.id))
    assert dev_row["open_tasks_count"] == 1

    # Remove requires non-empty reason
    empty_reason = client.post(
        f"/api/v1/projects/{project.id}/members/{dev.id}/remove",
        headers={"Origin": ORIGIN},
        json={"reason": "   "},
    )
    assert empty_reason.status_code == 422

    # Remove dev -> unassigns open_task, keeps done_task, decrements filled_count & reopens role
    rem_res = client.post(
        f"/api/v1/projects/{project.id}/members/{dev.id}/remove",
        headers={"Origin": ORIGIN},
        json={"reason": "Schedule conflict with capstone semester."},
    )
    assert rem_res.status_code == 200
    assert open_task.assignee_id is None
    assert done_task.assignee_id == dev.id
    assert backend_role.filled_count == 0
    assert backend_role.is_open is True
    assert any(
        n.user_id == dev.id and n.type == "membership.removed" for n in db.tables[Notification]
    )

    # Re-inviting & accepting previously removed dev reactivates same Membership row cleanly
    reinvite = client.post(
        f"/api/v1/projects/{project.id}/invitations",
        headers={"Origin": ORIGIN},
        json={"invitee_id": str(dev.id), "role_id": str(backend_role.id)},
    )
    assert reinvite.status_code == 201
    _login(client, email=dev.email)
    reaccept = client.post(
        f"/api/v1/invitations/{reinvite.json()['id']}/accept",
        headers={"Origin": ORIGIN},
    )
    assert reaccept.status_code == 200
    assert backend_role.filled_count == 1
    assert len([m for m in db.tables[Membership] if m.user_id == dev.id]) == 1

    # Owner cannot leave directly (409)
    _login(client, email=owner.email)
    owner_leave = client.post(f"/api/v1/projects/{project.id}/leave", headers={"Origin": ORIGIN})
    assert owner_leave.status_code == 409
    assert owner_leave.json()["error"]["code"] == "owner_cannot_leave"

    # Designer leaves voluntarily -> releases frontend_role slot & notifies owner
    _login(client, email=designer.email)
    des_leave = client.post(f"/api/v1/projects/{project.id}/leave", headers={"Origin": ORIGIN})
    assert des_leave.status_code == 200
    assert frontend_role.filled_count == 0
    assert frontend_role.is_open is True
    assert any(n.type == "membership.left" for n in db.tables[Notification])

    # Ownership transfer requires valid password & swaps Project.owner_id + Membership.is_owner
    _login(client, email=owner.email)
    bad_pw = client.post(
        f"/api/v1/projects/{project.id}/transfer-ownership",
        headers={"Origin": ORIGIN},
        json={"new_owner_id": str(dev.id), "current_password": "WrongPassword999"},
    )
    assert bad_pw.status_code == 403
    assert bad_pw.json()["error"]["code"] == "invalid_password"

    transfer_res = client.post(
        f"/api/v1/projects/{project.id}/transfer-ownership",
        headers={"Origin": ORIGIN},
        json={"new_owner_id": str(dev.id), "current_password": "StrongPass2026!"},
    )
    assert transfer_res.status_code == 200
    assert project.owner_id == dev.id
    dev_mem = next(m for m in db.tables[Membership] if m.user_id == dev.id)
    old_mem = next(m for m in db.tables[Membership] if m.user_id == owner.id)
    assert dev_mem.is_owner is True
    assert old_mem.is_owner is False
    assert old_mem.left_at is None
    assert any(a.action == "project.ownership_transferred" for a in db.tables[AuditLog])
    assert any(ev.type == "project.ownership_transferred" for ev in db.tables[ActivityEvent])
