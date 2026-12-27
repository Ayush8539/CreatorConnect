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
from app.models.collaboration import (
    ActivityEvent,
    Discussion,
    DiscussionComment,
    DiscussionRead,
    Milestone,
    Task,
    TaskComment,
)
from app.models.engagement import InteractionEvent, Notification
from app.models.identity import (
    AuditLog,
    EmailVerificationToken,
    User,
)
from app.models.identity import (
    Session as RefreshSession,
)
from app.models.profile import Profile
from app.models.project import Bookmark, Project, ProjectRole
from app.models.recruitment import Application, Invitation, Membership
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


class InMemoryWorkspaceSession:
    """In-memory ORM evaluator covering Phase 9 workspace models & lifecycle updates."""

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
            Bookmark: [],
            Application: [],
            Invitation: [],
            Membership: [],
            Milestone: [],
            Task: [],
            TaskComment: [],
            Discussion: [],
            DiscussionComment: [],
            DiscussionRead: [],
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
            val = InMemoryWorkspaceSession._resolve_operand(row, inner)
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
            left = InMemoryWorkspaceSession._resolve_operand(row, expr.left)
            right = InMemoryWorkspaceSession._resolve_operand(row, expr.right)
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


@pytest.fixture
def workspace_env() -> Generator[tuple[TestClient, InMemoryWorkspaceSession], None, None]:
    auth_rate_limiter.reset()
    get_settings.cache_clear()
    db = InMemoryWorkspaceSession()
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
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, db
    auth_rate_limiter.reset()
    get_settings.cache_clear()


def _create_user(
    client: TestClient,
    db: InMemoryWorkspaceSession,
    *,
    email: str,
    full_name: str,
) -> User:
    res = client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": "StrongPass2026!", "full_name": full_name},
    )
    assert res.status_code == 201, res.text
    user: User = next(u for u in db.tables[User] if u.email == email.lower())
    user.email_verified_at = datetime.now(UTC)
    return user


def _login(client: TestClient, email: str) -> None:
    res = client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": "StrongPass2026!"},
    )
    assert res.status_code == 200, res.text


def _seed_workspace_team(
    db: InMemoryWorkspaceSession,
    *,
    owner: User,
    member_one: User,
    member_two: User,
    removed_member: User,
) -> Project:
    project = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="Orbit Task Board",
        slug="orbit-task-board",
        summary="Private team studio for Orbit product sprints.",
        description="Building internal collaboration workflows.",
        category="Web Apps",
        stage="building",
        status="in_progress",
        is_remote=True,
        repository_url="https://github.com/orbit/app",
        website_url="https://orbit.example.org",
    )
    role = ProjectRole(
        id=uuid.uuid4(),
        project_id=project.id,
        title="Core Engineer",
        description="Implements Kanban backend.",
        slots=2,
        filled_count=2,
        experience_level="intermediate",
        is_open=False,
    )
    now = datetime.now(UTC)
    db.add(project)
    db.add(role)
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=project.id,
            user_id=owner.id,
            role_id=None,
            is_owner=True,
            joined_at=now,
        )
    )
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=project.id,
            user_id=member_one.id,
            role_id=role.id,
            is_owner=False,
            joined_at=now,
        )
    )
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=project.id,
            user_id=member_two.id,
            role_id=role.id,
            is_owner=False,
            joined_at=now,
        )
    )
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=project.id,
            user_id=removed_member.id,
            role_id=role.id,
            is_owner=False,
            joined_at=now - timedelta(days=5),
            left_at=now - timedelta(days=1),
            removal_reason="Left after milestone 0.",
        )
    )
    return project


def test_workspace_privacy_blocks_non_members_and_removed_members_on_every_endpoint(
    workspace_env: tuple[TestClient, InMemoryWorkspaceSession],
) -> None:
    client, db = workspace_env
    owner = _create_user(client, db, email="owner@wrk.com", full_name="Aria Owner")
    member_one = _create_user(client, db, email="m1@wrk.com", full_name="Meera Dev")
    member_two = _create_user(client, db, email="m2@wrk.com", full_name="Sam Design")
    removed = _create_user(client, db, email="rem@wrk.com", full_name="Ex Member")
    outsider = _create_user(client, db, email="out@wrk.com", full_name="Outside User")

    project = _seed_workspace_team(
        db,
        owner=owner,
        member_one=member_one,
        member_two=member_two,
        removed_member=removed,
    )

    # Seed 1 task, 1 milestone, 1 discussion + comment as owner so IDs exist for endpoint checks
    _login(client, owner.email)
    ms_res = client.post(
        f"/api/v1/workspace/{project.id}/milestones",
        headers={"Origin": ORIGIN},
        json={"title": "MVP Beta"},
    )
    assert ms_res.status_code == 201
    milestone_id = ms_res.json()["id"]

    task_res = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "Protect endpoints", "milestone_id": milestone_id},
    )
    assert task_res.status_code == 201
    task_id = task_res.json()["id"]

    disc_res = client.post(
        f"/api/v1/workspace/{project.id}/discussions",
        headers={"Origin": ORIGIN},
        json={"title": "Launch plan", "body": "Private discussion notes."},
    )
    assert disc_res.status_code == 201
    discussion_id = disc_res.json()["id"]

    c_res = client.post(
        f"/api/v1/discussions/{discussion_id}/comments",
        headers={"Origin": ORIGIN},
        json={"body": "Agreed."},
    )
    assert c_res.status_code == 201
    comment_id = c_res.json()["comments"][0]["id"]

    calls: list[tuple[str, str, dict[str, Any] | None]] = [
        ("GET", f"/api/v1/workspace/{project.id}/overview", None),
        ("GET", f"/api/v1/workspace/{project.id}/activity", None),
        ("GET", f"/api/v1/workspace/{project.id}/tasks", None),
        ("POST", f"/api/v1/workspace/{project.id}/tasks", {"title": "Leak test"}),
        ("GET", f"/api/v1/tasks/{task_id}", None),
        ("PUT", f"/api/v1/tasks/{task_id}", {"title": "Tamper"}),
        ("POST", f"/api/v1/tasks/{task_id}/move", {"status": "done", "target_index": 0}),
        ("POST", f"/api/v1/tasks/{task_id}/comments", {"body": "Leak"}),
        ("DELETE", f"/api/v1/tasks/{task_id}", None),
        ("GET", f"/api/v1/workspace/{project.id}/milestones", None),
        ("POST", f"/api/v1/workspace/{project.id}/milestones", {"title": "Leak ms"}),
        (
            "PUT",
            f"/api/v1/workspace/{project.id}/milestones/reorder",
            {"milestone_ids": [milestone_id]},
        ),
        ("PUT", f"/api/v1/milestones/{milestone_id}", {"title": "Tamper"}),
        ("DELETE", f"/api/v1/milestones/{milestone_id}", None),
        ("GET", f"/api/v1/workspace/{project.id}/discussions", None),
        ("POST", f"/api/v1/workspace/{project.id}/discussions", {"title": "X", "body": "Y"}),
        ("GET", f"/api/v1/discussions/{discussion_id}", None),
        ("PUT", f"/api/v1/discussions/{discussion_id}", {"title": "Edit"}),
        ("POST", f"/api/v1/discussions/{discussion_id}/pin", {"is_pinned": True}),
        ("POST", f"/api/v1/discussions/{discussion_id}/read", None),
        ("POST", f"/api/v1/discussions/{discussion_id}/comments", {"body": "Reply"}),
        ("DELETE", f"/api/v1/discussion-comments/{comment_id}", None),
        ("DELETE", f"/api/v1/discussions/{discussion_id}", None),
    ]

    # 1. Anonymous caller rejected (401)
    client.cookies.clear()
    for method, path, payload in calls:
        resp = client.request(method, path, headers={"Origin": ORIGIN}, json=payload)
        assert resp.status_code == 401, (
            f"Expected 401 for anon {method} {path}, got {resp.status_code}"
        )

    # 2. Signed-in outsider AND removed member get 404 on every workspace resource
    for blocked_user in (outsider, removed):
        _login(client, blocked_user.email)
        for method, path, payload in calls:
            resp = client.request(method, path, headers={"Origin": ORIGIN}, json=payload)
            assert resp.status_code == 404, (
                f"Expected 404 for {blocked_user.email} on {method} {path}, "
                f"got {resp.status_code}: {resp.text}"
            )


def test_kanban_positioning_filters_permissions_and_activity_feed(
    workspace_env: tuple[TestClient, InMemoryWorkspaceSession],
) -> None:
    client, db = workspace_env
    owner = _create_user(client, db, email="owner@kan.com", full_name="Aria Owner")
    meera = _create_user(client, db, email="meera@kan.com", full_name="Meera Builder")
    sam = _create_user(client, db, email="sam@kan.com", full_name="Sam Reviewer")
    outsider = _create_user(client, db, email="out@kan.com", full_name="Outsider")

    project = _seed_workspace_team(
        db, owner=owner, member_one=meera, member_two=sam, removed_member=outsider
    )
    _login(client, meera.email)

    # Non-member assignee rejected cleanly (409)
    bad_assign = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "Ghost assignee", "assignee_id": str(outsider.id)},
    )
    assert bad_assign.status_code == 409

    t1 = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={
            "title": "Design login screen",
            "priority": "high",
            "assignee_id": str(sam.id),
            "due_date": (date.today() - timedelta(days=2)).isoformat(),
        },
    ).json()
    t2 = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "Wire OAuth callback", "priority": "medium"},
    ).json()
    t3 = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "Add rate limiter", "priority": "urgent"},
    ).json()

    # Assigning Sam notified Sam
    assert any(n.user_id == sam.id and n.type == "task.assigned" for n in db.tables[Notification])

    # Move t3 between t1 (1000) and t2 (2000) inside todo -> midpoint 1500 persists
    mid_move = client.post(
        f"/api/v1/tasks/{t3['id']}/move",
        headers={"Origin": ORIGIN},
        json={"status": "todo", "target_index": 1},
    )
    assert mid_move.status_code == 200
    assert mid_move.json()["position"] == 1500.0

    # Move t1 -> Review -> Done (sets completed_at) -> In Progress (clears completed_at)
    rev = client.post(
        f"/api/v1/tasks/{t1['id']}/move",
        headers={"Origin": ORIGIN},
        json={"status": "review", "target_index": 0},
    )
    assert rev.status_code == 200

    done = client.post(
        f"/api/v1/tasks/{t1['id']}/move",
        headers={"Origin": ORIGIN},
        json={"status": "done", "target_index": 0},
    )
    assert done.status_code == 200
    assert done.json()["completed_at"] is not None

    reopen = client.post(
        f"/api/v1/tasks/{t1['id']}/move",
        headers={"Origin": ORIGIN},
        json={"status": "in_progress", "target_index": 0},
    )
    assert reopen.status_code == 200
    assert reopen.json()["completed_at"] is None

    # Filters: overdue & priority & search
    overdue_res = client.get(f"/api/v1/workspace/{project.id}/tasks?overdue=true")
    assert overdue_res.status_code == 200
    assert [t["id"] for t in overdue_res.json()["items"]] == [t1["id"]]

    # Comment on t1 -> notifies Sam; Sam can delete t1 (assignee) but not t2 (Meera's task)
    comment_res = client.post(
        f"/api/v1/tasks/{t1['id']}/comments",
        headers={"Origin": ORIGIN},
        json={"body": "Checked contrast tokens."},
    )
    assert comment_res.status_code == 201
    assert comment_res.json()["comment_count"] == 1

    _login(client, sam.email)
    forbidden_del = client.delete(f"/api/v1/tasks/{t2['id']}", headers={"Origin": ORIGIN})
    assert forbidden_del.status_code == 403

    allowed_del = client.delete(f"/api/v1/tasks/{t1['id']}", headers={"Origin": ORIGIN})
    assert allowed_del.status_code == 204

    # Activity feed has human-readable move summary
    activity_res = client.get(f"/api/v1/workspace/{project.id}/activity")
    assert activity_res.status_code == 200
    summaries = [ev["summary"] for ev in activity_res.json()]
    assert any('moved "Design login screen" to Review.' in s for s in summaries)


def test_milestones_discussions_and_completion_flow(
    workspace_env: tuple[TestClient, InMemoryWorkspaceSession],
) -> None:
    client, db = workspace_env
    owner = _create_user(client, db, email="owner@ms.com", full_name="Aria Owner")
    member = _create_user(client, db, email="dev@ms.com", full_name="Rohan Builder")
    other = _create_user(client, db, email="other@ms.com", full_name="Neha Reviewer")

    project = _seed_workspace_team(
        db, owner=owner, member_one=member, member_two=other, removed_member=other
    )
    # Undo removed marker for `other` since we want 3 active members cleanly
    for m in db.tables[Membership]:
        if m.user_id == other.id:
            m.left_at = None

    _login(client, member.email)

    # Milestones CRUD, link task, suggest completion when all linked tasks done, reorder
    m1 = client.post(
        f"/api/v1/workspace/{project.id}/milestones",
        headers={"Origin": ORIGIN},
        json={
            "title": "Alpha Prototype",
            "due_date": (date.today() + timedelta(days=5)).isoformat(),
        },
    ).json()
    m2 = client.post(
        f"/api/v1/workspace/{project.id}/milestones",
        headers={"Origin": ORIGIN},
        json={"title": "Public Launch"},
    ).json()

    task = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "Complete onboarding tests", "milestone_id": m1["id"]},
    ).json()
    assert (
        client.post(
            f"/api/v1/tasks/{task['id']}/move",
            headers={"Origin": ORIGIN},
            json={"status": "done", "target_index": 0},
        ).status_code
        == 200
    )

    ms_list = client.get(f"/api/v1/workspace/{project.id}/milestones").json()
    alpha = next(m for m in ms_list if m["id"] == m1["id"])
    assert alpha["total_tasks"] == 1
    assert alpha["done_tasks"] == 1
    assert alpha["suggest_complete"] is True

    reordered = client.put(
        f"/api/v1/workspace/{project.id}/milestones/reorder",
        headers={"Origin": ORIGIN},
        json={"milestone_ids": [m2["id"], m1["id"]]},
    )
    assert reordered.status_code == 200
    assert [m["id"] for m in reordered.json()] == [m2["id"], m1["id"]]

    # Member cannot post announcement (403); Owner CAN post pinned announcement & notify team
    bad_ann = client.post(
        f"/api/v1/workspace/{project.id}/discussions",
        headers={"Origin": ORIGIN},
        json={"title": "Fake Notice", "body": "Hi", "is_announcement": True},
    )
    assert bad_ann.status_code == 403

    _login(client, owner.email)
    ann_res = client.post(
        f"/api/v1/workspace/{project.id}/discussions",
        headers={"Origin": ORIGIN},
        json={
            "title": "Code Freeze Friday",
            "body": "Merge open PRs.<script>alert(1)</script>",
            "is_announcement": True,
            "is_pinned": True,
        },
    )
    assert ann_res.status_code == 201
    ann = ann_res.json()
    assert "<script>" not in ann["body"]
    assert any(
        n.user_id == member.id and n.type == "discussion.announcement"
        for n in db.tables[Notification]
    )

    # Unread check: member sees unread, marks read -> clear; owner comments -> unread again!
    _login(client, member.email)
    disc_list_before = client.get(f"/api/v1/workspace/{project.id}/discussions").json()
    assert disc_list_before["unread_count"] == 1
    assert disc_list_before["items"][0]["is_unread"] is True

    assert (
        client.post(f"/api/v1/discussions/{ann['id']}/read", headers={"Origin": ORIGIN}).status_code
        == 200
    )
    disc_list_read = client.get(f"/api/v1/workspace/{project.id}/discussions").json()
    assert disc_list_read["unread_count"] == 0

    _login(client, owner.email)
    # Add 1 open task to trigger completion confirmation first, then confirm completion
    client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "Final deploy check"},
    )
    confirm_needed = client.post(
        f"/api/v1/projects/{project.id}/complete",
        headers={"Origin": ORIGIN},
        json={"confirm": False},
    )
    assert confirm_needed.status_code == 409

    comp_res = client.post(
        f"/api/v1/projects/{project.id}/complete",
        headers={"Origin": ORIGIN},
        json={"confirm": True},
    )
    assert comp_res.status_code == 200
    assert comp_res.json()["status"] == "completed"
    assert any(n.type == "project.completed" for n in db.tables[Notification])

    # Workspace overview & tasks show read-only; mutating tasks returns 409
    ov = client.get(f"/api/v1/workspace/{project.id}/overview").json()
    assert ov["tasks_read_only"] is True
    assert ov["discussions_locked"] is False
    assert ov["pinned_announcement"]["id"] == ann["id"]

    blocked_task = client.post(
        f"/api/v1/workspace/{project.id}/tasks",
        headers={"Origin": ORIGIN},
        json={"title": "After ship task"},
    )
    assert blocked_task.status_code == 409
    assert blocked_task.json()["error"]["code"] == "workspace_read_only"

    # Discussions remain open within 30 days, then lock after 30 days
    open_disc = client.post(
        f"/api/v1/workspace/{project.id}/discussions",
        headers={"Origin": ORIGIN},
        json={"title": "Retro notes", "body": "What went well in this release."},
    )
    assert open_disc.status_code == 201

    project.completed_at = datetime.now(UTC) - timedelta(days=31)
    locked_disc = client.post(
        f"/api/v1/workspace/{project.id}/discussions",
        headers={"Origin": ORIGIN},
        json={"title": "Day 31 post", "body": "Too late."},
    )
    assert locked_disc.status_code == 409
    assert locked_disc.json()["error"]["code"] == "discussions_locked"
