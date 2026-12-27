from __future__ import annotations

import io
import uuid
from collections.abc import Generator, Iterable
from datetime import UTC, datetime
from operator import attrgetter
from pathlib import Path
from typing import Any

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import get_db
from app.core.rate_limit import auth_rate_limiter
from app.factory import create_app
from app.models.collaboration import ActivityEvent, Task
from app.models.engagement import InteractionEvent, Notification, Review
from app.models.identity import (
    AuditLog,
    EmailVerificationToken,
    User,
)
from app.models.identity import (
    Session as RefreshSession,
)
from app.models.profile import (
    PortfolioItem,
    Profile,
    Skill,
    SkillAlias,
    SkillRequest,
    UserSkill,
)
from app.models.project import Bookmark, Project, ProjectRole, RoleSkill
from app.models.recruitment import Application, Membership
from fastapi.testclient import TestClient
from PIL import Image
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
VALID_DESC = (
    "## Problem Statement\n"
    "Building a **collaborative study planner** for computer science students with structured "
    "milestones, peer design feedback, and weekly progress tracking.\n\n"
    "- Clean accessibility first\n"
    "- Async-friendly weekly syncs\n"
    "[Project Spec](https://example.org/spec)"
)


class _ScalarResult:
    def __init__(self, values: list[Any]) -> None:
        self._values = values

    def all(self) -> list[Any]:
        return list(self._values)


class InMemoryProjectSession:
    """In-memory ORM evaluator covering Project, Role, Membership, Notification, and Events."""

    def __init__(self) -> None:
        self.tables: dict[type[Any], list[Any]] = {
            User: [],
            Profile: [],
            RefreshSession: [],
            EmailVerificationToken: [],
            AuditLog: [],
            Skill: [],
            SkillAlias: [],
            UserSkill: [],
            PortfolioItem: [],
            SkillRequest: [],
            Project: [],
            ProjectRole: [],
            RoleSkill: [],
            Bookmark: [],
            Membership: [],
            Application: [],
            Task: [],
            ActivityEvent: [],
            Notification: [],
            InteractionEvent: [],
            Review: [],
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
        if isinstance(obj, Application | SkillRequest) and getattr(obj, "status", None) is None:
            obj.status = "pending"
        if isinstance(obj, Task) and getattr(obj, "status", None) is None:
            obj.status = "todo"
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
            val = InMemoryProjectSession._resolve_operand(row, inner)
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
            left = InMemoryProjectSession._resolve_operand(row, expr.left)
            right = InMemoryProjectSession._resolve_operand(row, expr.right)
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
                raise TypeError(f"Unsupported operator: {op!r}")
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


def _seed_catalog_skills(db: InMemoryProjectSession) -> list[Skill]:
    specs = (
        ("React", "react", "frontend"),
        ("TypeScript", "typescript", "frontend"),
        ("FastAPI", "fastapi", "backend"),
        ("PostgreSQL", "postgresql", "backend"),
        ("Figma", "figma", "design"),
    )
    created: list[Skill] = []
    for name, slug, category in specs:
        skill = Skill(id=uuid.uuid4(), name=name, slug=slug, category=category, is_active=True)
        db.add(skill)
        created.append(skill)
    return created


def _make_cover_bytes(*, width: int = 1920, height: int = 1080, with_exif: bool = False) -> bytes:
    img = Image.new("RGB", (width, height), color=(140, 210, 80))
    buf = io.BytesIO()
    if with_exif:
        exif = Image.Exif()
        exif[0x010F] = "CreatorCamera"
        img.save(buf, format="JPEG", exif=exif.tobytes())
    else:
        img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def project_env(tmp_path: Path) -> tuple[Settings, InMemoryProjectSession, list[Skill]]:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:pw@localhost:5432/cc",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        allowed_origins=[ORIGIN],
        media_storage_dir=str(tmp_path / "media"),
    )
    db = InMemoryProjectSession()
    skills = _seed_catalog_skills(db)
    return settings, db, skills


@pytest.fixture
def make_client(
    project_env: tuple[Settings, InMemoryProjectSession, list[Skill]],
) -> Generator[TestClient, None, None]:
    settings, db, _skills = project_env
    auth_rate_limiter.reset()
    get_settings.cache_clear()
    app = create_app(settings=settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app, raise_server_exceptions=False) as tc:
        yield tc
    auth_rate_limiter.reset()
    get_settings.cache_clear()


def _register_and_verify(
    client: TestClient,
    db: InMemoryProjectSession,
    *,
    name: str,
    email: str,
    verify: bool = True,
) -> dict[str, Any]:
    client.cookies.clear()
    res = client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={"full_name": name, "email": email, "password": "StrongCreator!2026"},
    )
    assert res.status_code == 201
    user = next(u for u in db.tables[User] if u.email == email.lower())
    if verify:
        user.email_verified_at = datetime.now(UTC)
    return dict(res.json())


def _login_user(client: TestClient, *, email: str) -> None:
    client.cookies.clear()
    res = client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": "StrongCreator!2026"},
    )
    assert res.status_code == 200


def test_draft_creation_publish_gates_and_markdown_sanitization(
    make_client: TestClient,
    project_env: tuple[Settings, InMemoryProjectSession, list[Skill]],
) -> None:
    _settings, db, skills = project_env
    client = make_client
    _register_and_verify(client, db, name="Aarav Patel", email="aarav@example.dev", verify=False)

    # Create first draft with dangerous XSS payloads and no roles yet
    draft_res = client.post(
        "/api/v1/projects",
        headers={"Origin": ORIGIN},
        json={
            "title": "Campus Study Rooms Finder",
            "summary": "Real-time availability tracker for open university study spaces.",
            "category": "EdTech",
            "stage": "idea",
            "description": (
                "Too short description <script>alert(1)</script> "
                "[Bad](javascript:alert(2)) <img src=x onerror=alert(3)>"
            ),
            "tags": ["Study", "study", "Campus"],
            "is_remote": True,
        },
    )
    assert draft_res.status_code == 201
    draft = draft_res.json()
    project_id = draft["id"]
    slug = draft["slug"]
    assert draft["status"] == "draft"
    assert draft["tags"] == ["study", "campus"]
    assert "<script" not in draft["description"].lower()
    assert "javascript:" not in draft["description"].lower()
    assert "onerror" not in draft["description"].lower()
    assert draft["can_publish"] is False
    assert any("100 characters" in item for item in draft["publish_missing_items"])
    assert any("collaborator role" in item for item in draft["publish_missing_items"])

    # Owner Membership created automatically on draft
    owner_memberships = [
        m for m in db.tables[Membership] if str(m.project_id) == project_id and m.is_owner
    ]
    assert len(owner_memberships) == 1

    # Duplicate draft title produces unique suffix slug
    dup_res = client.post(
        "/api/v1/projects",
        headers={"Origin": ORIGIN},
        json={
            "title": "Campus Study Rooms Finder",
            "summary": "Second prototype exploring campus study spaces on mobile.",
            "category": "EdTech",
            "stage": "idea",
        },
    )
    assert dup_res.status_code == 201
    assert dup_res.json()["slug"].startswith("campus-study-rooms-finder-")
    assert dup_res.json()["slug"] != slug

    # Draft is hidden (404) from anonymous viewer and another user
    client.cookies.clear()
    assert client.get(f"/api/v1/projects/{slug}").status_code == 404

    _register_and_verify(client, db, name="Other Viewer", email="viewer@example.dev", verify=True)
    assert client.get(f"/api/v1/projects/{slug}").status_code == 404

    # Log back in as unverified owner -> publish blocked by unverified email (403)
    _login_user(client, email="aarav@example.dev")
    unverified_pub = client.post(
        f"/api/v1/projects/{project_id}/publish",
        headers={"Origin": ORIGIN},
    )
    assert unverified_pub.status_code == 403
    assert unverified_pub.json()["error"]["code"] == "email_not_verified"

    # Mark owner verified -> still blocked with 422 because description/roles incomplete
    owner = next(u for u in db.tables[User] if u.email == "aarav@example.dev")
    owner.email_verified_at = datetime.now(UTC)

    invalid_pub = client.post(
        f"/api/v1/projects/{project_id}/publish",
        headers={"Origin": ORIGIN},
    )
    assert invalid_pub.status_code == 422
    assert invalid_pub.json()["error"]["code"] == "publish_validation_failed"

    # Fix description, add role with only nice_to_have -> still blocked cleanly
    client.put(
        f"/api/v1/projects/{project_id}",
        headers={"Origin": ORIGIN},
        json={"description": VALID_DESC},
    )
    role_res = client.post(
        f"/api/v1/projects/{project_id}/roles",
        headers={"Origin": ORIGIN},
        json={
            "title": "Frontend Engineer",
            "description": "Build calendar timeline and accessible keyboard filters.",
            "slots": 2,
            "experience_level": "intermediate",
            "skills": [{"skill_id": str(skills[0].id), "importance": "nice_to_have"}],
        },
    )
    assert role_res.status_code == 201
    role_id = role_res.json()["roles"][0]["id"]

    missing_req_pub = client.post(
        f"/api/v1/projects/{project_id}/publish",
        headers={"Origin": ORIGIN},
    )
    assert missing_req_pub.status_code == 422

    # Add required skill -> publish succeeds
    client.put(
        f"/api/v1/projects/{project_id}/roles/{role_id}/skills",
        headers={"Origin": ORIGIN},
        json={
            "skills": [
                {"skill_id": str(skills[0].id), "importance": "required"},
                {"skill_id": str(skills[1].id), "importance": "nice_to_have"},
            ]
        },
    )
    pub_res = client.post(
        f"/api/v1/projects/{project_id}/publish",
        headers={"Origin": ORIGIN},
    )
    assert pub_res.status_code == 200
    pub_data = pub_res.json()
    assert pub_data["status"] == "open"
    assert pub_data["published_at"] is not None


def test_post_publish_role_guards_applicant_notifications_and_lifecycle_transitions(
    make_client: TestClient,
    project_env: tuple[Settings, InMemoryProjectSession, list[Skill]],
) -> None:
    _settings, db, skills = project_env
    client = make_client
    _register_and_verify(client, db, name="Nia Owner", email="nia@example.dev", verify=True)

    create_res = client.post(
        "/api/v1/projects",
        headers={"Origin": ORIGIN},
        json={
            "title": "Open Source Lab Notebooks",
            "summary": "Interactive lab notebook manager for university engineering cohorts.",
            "category": "Developer Tools",
            "stage": "prototype",
            "description": VALID_DESC,
            "is_remote": True,
            "weekly_commitment_hours": 10,
            "roles": [
                {
                    "title": "Backend Engineer",
                    "description": "Design FastAPI storage and Postgres schema migrations.",
                    "slots": 2,
                    "experience_level": "intermediate",
                    "skills": [{"skill_id": str(skills[2].id), "importance": "required"}],
                },
                {
                    "title": "Product Designer",
                    "description": "Design typography and calm notebook reader layouts.",
                    "slots": 1,
                    "experience_level": "beginner",
                    "skills": [{"skill_id": str(skills[4].id), "importance": "required"}],
                },
            ],
        },
    )
    assert create_res.status_code == 201
    proj = create_res.json()
    project_id = uuid.UUID(proj["id"])
    backend_role = next(r for r in proj["roles"] if r["title"] == "Backend Engineer")
    design_role = next(r for r in proj["roles"] if r["title"] == "Product Designer")

    pub_res = client.post(
        f"/api/v1/projects/{project_id}/publish",
        headers={"Origin": ORIGIN},
    )
    assert pub_res.status_code == 200

    # Seed an accepted member (filled_count=1) and a pending applicant in Designer
    member_user = User(
        id=uuid.uuid4(),
        email="member@example.dev",
        password_hash="x",
        role="creator",
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    applicant_user = User(
        id=uuid.uuid4(),
        email="applicant@example.dev",
        password_hash="x",
        role="creator",
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db.add(member_user)
    db.add(applicant_user)
    db.add(
        Profile(
            id=uuid.uuid4(),
            user_id=member_user.id,
            username="member_sam",
            full_name="Sam Collaborator",
            experience_level="intermediate",
            availability_hours_per_week=10,
        )
    )

    backend_role_obj = next(r for r in db.tables[ProjectRole] if str(r.id) == backend_role["id"])
    backend_role_obj.filled_count = 1
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=project_id,
            user_id=member_user.id,
            role_id=uuid.UUID(backend_role["id"]),
            is_owner=False,
            joined_at=datetime.now(UTC),
        )
    )
    db.add(
        Application(
            id=uuid.uuid4(),
            project_id=project_id,
            role_id=uuid.UUID(design_role["id"]),
            applicant_id=applicant_user.id,
            message="Excited to help craft the notebook typography.",
            status="pending",
        )
    )

    # 1. Cannot shrink role slots below filled_count (1)
    shrink_res = client.put(
        f"/api/v1/projects/{project_id}/roles/{backend_role['id']}",
        headers={"Origin": ORIGIN},
        json={
            "title": "Backend Engineer",
            "description": "Updated",
            "slots": 0,  # pydantic validates ge=1 first; test shrinking from 2 -> 1 when filled=2
            "experience_level": "intermediate",
        },
    )
    assert shrink_res.status_code == 422

    backend_role_obj.slots = 3
    backend_role_obj.filled_count = 2
    shrink_conflict = client.put(
        f"/api/v1/projects/{project_id}/roles/{backend_role['id']}",
        headers={"Origin": ORIGIN},
        json={
            "title": "Backend Engineer",
            "description": "Updated",
            "slots": 1,
            "experience_level": "intermediate",
        },
    )
    assert shrink_conflict.status_code == 409
    assert shrink_conflict.json()["error"]["code"] == "role_slots_below_filled"

    # Reset filled_count to 1 and close/reopen individual role recruiting
    backend_role_obj.filled_count = 1
    close_role = client.patch(
        f"/api/v1/projects/{project_id}/roles/{backend_role['id']}/recruiting",
        headers={"Origin": ORIGIN},
        json={"is_open": False},
    )
    assert close_role.status_code == 200
    closed_backend = next(r for r in close_role.json()["roles"] if r["id"] == backend_role["id"])
    assert closed_backend["is_open"] is False

    # 2. Cannot delete role with accepted member -> 409
    del_filled = client.delete(
        f"/api/v1/projects/{project_id}/roles/{backend_role['id']}",
        headers={"Origin": ORIGIN},
    )
    assert del_filled.status_code == 409
    assert del_filled.json()["error"]["code"] == "role_has_members"

    # 3. Material edit notifies applicants; deleting unfilled role removes & notifies
    client.put(
        f"/api/v1/projects/{project_id}",
        headers={"Origin": ORIGIN},
        json={"title": "Open Source Lab Notebooks v2"},
    )
    assert any(
        n.user_id == applicant_user.id and n.type == "project.updated"
        for n in db.tables[Notification]
    )

    del_design = client.delete(
        f"/api/v1/projects/{project_id}/roles/{design_role['id']}",
        headers={"Origin": ORIGIN},
    )
    assert del_design.status_code == 200
    assert len(del_design.json()["roles"]) == 1
    assert any(
        n.user_id == applicant_user.id and n.type == "role.deleted" for n in db.tables[Notification]
    )

    # 4. Max 8 roles enforced
    for idx in range(7):
        r_res = client.post(
            f"/api/v1/projects/{project_id}/roles",
            headers={"Origin": ORIGIN},
            json={
                "title": f"Extra Role {idx + 1}",
                "description": "Helper role description",
                "slots": 1,
                "experience_level": "beginner",
                "skills": [{"skill_id": str(skills[0].id), "importance": "required"}],
            },
        )
        assert r_res.status_code == 201
    ninth = client.post(
        f"/api/v1/projects/{project_id}/roles",
        headers={"Origin": ORIGIN},
        json={
            "title": "Ninth Role Overflow",
            "description": "Should be rejected",
            "slots": 1,
            "experience_level": "beginner",
            "skills": [{"skill_id": str(skills[0].id), "importance": "required"}],
        },
    )
    assert ninth.status_code == 409
    assert ninth.json()["error"]["code"] == "role_limit_reached"

    # 5. Unpublish blocked because accepted collaborator exists; soft delete blocked too
    unpub_blocked = client.post(
        f"/api/v1/projects/{project_id}/unpublish",
        headers={"Origin": ORIGIN},
    )
    assert unpub_blocked.status_code == 409
    del_proj_blocked = client.delete(f"/api/v1/projects/{project_id}", headers={"Origin": ORIGIN})
    assert del_proj_blocked.status_code == 409

    # 6. Cannot jump straight from open -> completed
    bad_complete = client.post(
        f"/api/v1/projects/{project_id}/complete",
        headers={"Origin": ORIGIN},
        json={"confirm": True},
    )
    assert bad_complete.status_code == 409

    # 7. open -> in_progress (closing remaining open roles)
    start_res = client.post(
        f"/api/v1/projects/{project_id}/start",
        headers={"Origin": ORIGIN},
        json={"close_recruiting": True},
    )
    assert start_res.status_code == 200
    assert start_res.json()["status"] == "in_progress"
    assert all(r["is_open"] is False for r in start_res.json()["roles"])

    # Add open task and verify complete requires explicit confirmation first
    db.add(
        Task(
            id=uuid.uuid4(),
            project_id=project_id,
            title="Finalize docs",
            status="todo",
            priority="medium",
            created_by=member_user.id,
        )
    )
    confirm_needed = client.post(
        f"/api/v1/projects/{project_id}/complete",
        headers={"Origin": ORIGIN},
        json={"confirm": False},
    )
    assert confirm_needed.status_code == 409
    assert confirm_needed.json()["error"]["code"] == "confirmation_required"

    # Confirm completion -> marks completed, notifies members, locks further edits
    complete_res = client.post(
        f"/api/v1/projects/{project_id}/complete",
        headers={"Origin": ORIGIN},
        json={"confirm": True},
    )
    assert complete_res.status_code == 200
    assert complete_res.json()["status"] == "completed"
    assert complete_res.json()["completed_at"] is not None
    assert complete_res.json()["can_edit"] is False
    assert any(
        n.user_id == member_user.id and n.type == "project.completed"
        for n in db.tables[Notification]
    )

    locked_edit = client.put(
        f"/api/v1/projects/{project_id}",
        headers={"Origin": ORIGIN},
        json={"summary": "Attempted post-completion mutation should fail with 409 conflict."},
    )
    assert locked_edit.status_code == 409


def test_cover_upload_views_apply_reasons_archive_restore_and_owner_dashboard(
    make_client: TestClient,
    project_env: tuple[Settings, InMemoryProjectSession, list[Skill]],
) -> None:
    _settings, db, skills = project_env
    client = make_client
    _register_and_verify(client, db, name="Zara Lead", email="zara@example.dev", verify=True)

    # Cover upload strips EXIF, downscales, rejects invalid payload
    bad_upload = client.post(
        "/api/v1/projects/cover",
        headers={"Origin": ORIGIN},
        files={"file": ("evil.png", b"not-an-image", "image/png")},
    )
    assert bad_upload.status_code == 422

    cover_res = client.post(
        "/api/v1/projects/cover",
        headers={"Origin": ORIGIN},
        files={"file": ("hero.jpg", _make_cover_bytes(with_exif=True), "image/jpeg")},
    )
    assert cover_res.status_code == 200
    cover_payload = cover_res.json()
    assert cover_payload["url"].startswith("/api/v1/media/covers/")
    assert cover_payload["width"] <= 1600
    assert cover_payload["height"] <= 900

    media_get = client.get(cover_payload["url"])
    assert media_get.status_code == 200
    assert media_get.headers["content-type"] == "image/webp"
    assert media_get.headers["x-content-type-options"] == "nosniff"
    served_img = Image.open(io.BytesIO(media_get.content))
    assert len(served_img.getexif()) == 0

    # Create + publish two projects so More From This Owner shows the sibling
    p1 = client.post(
        "/api/v1/projects",
        headers={"Origin": ORIGIN},
        json={
            "title": "Design System Playground",
            "summary": "Calm accessible React component workbench for cross-functional teams.",
            "category": "Design & Creative",
            "stage": "building",
            "description": VALID_DESC,
            "cover_image_url": cover_payload["url"],
            "roles": [
                {
                    "title": "UI Engineer",
                    "description": "Build accessible token primitives.",
                    "slots": 1,
                    "experience_level": "intermediate",
                    "skills": [{"skill_id": str(skills[0].id), "importance": "required"}],
                }
            ],
        },
    ).json()
    client.post(f"/api/v1/projects/{p1['id']}/publish", headers={"Origin": ORIGIN})

    p2 = client.post(
        "/api/v1/projects",
        headers={"Origin": ORIGIN},
        json={
            "title": "Accessibility Audit CLI",
            "summary": "Fast automated WCAG contrast checker built for static developer pipelines.",
            "category": "Developer Tools",
            "stage": "idea",
            "description": VALID_DESC,
            "roles": [
                {
                    "title": "Backend CLI Engineer",
                    "description": "Parse AST rules cleanly.",
                    "slots": 1,
                    "experience_level": "intermediate",
                    "skills": [{"skill_id": str(skills[2].id), "importance": "required"}],
                }
            ],
        },
    ).json()
    client.post(f"/api/v1/projects/{p2['id']}/publish", headers={"Origin": ORIGIN})

    # Owner detail view sets disabled reason, applications summary, and sibling card
    owner_detail = client.get(f"/api/v1/projects/{p1['slug']}").json()
    assert owner_detail["is_owner"] is True
    assert owner_detail["applications_by_status"] == {
        "pending": 0,
        "accepted": 0,
        "rejected": 0,
        "withdrawn": 0,
    }
    assert owner_detail["roles"][0]["apply_eligible"] is False
    assert owner_detail["roles"][0]["apply_disabled_reason"] == "Your own project"
    assert len(owner_detail["more_from_owner"]) == 1

    # Owner dashboard + My Projects
    dash = client.get(f"/api/v1/projects/{p1['id']}/dashboard")
    assert dash.status_code == 200
    assert dash.json()["open_roles_count"] == 1
    assert dash.json()["total_slots"] == 1
    assert len(dash.json()["recent_activity"]) >= 2

    mine = client.get("/api/v1/projects/mine")
    assert mine.status_code == 200
    assert len(mine.json()["owned"]) == 2
    assert mine.json()["joined"] == []

    # Anonymous viewer triggers 1 deduplicated InteractionEvent per UTC day
    client.cookies.clear()
    anon_1 = client.get(f"/api/v1/projects/{p1['slug']}").json()
    anon_2 = client.get(f"/api/v1/projects/{p1['slug']}").json()
    assert anon_1["applications_by_status"] is None
    assert anon_1["roles"][0]["apply_disabled_reason"] == "Sign in to apply"
    assert anon_2["roles"][0]["apply_eligible"] is False
    anon_views = [
        ev
        for ev in db.tables[InteractionEvent]
        if ev.event_type == "project_view" and str(ev.target_id) == p1["id"] and ev.user_id is None
    ]
    assert len(anon_views) == 1

    # Unverified visitor gets "Verify your email to apply"; verified visitor becomes eligible
    _register_and_verify(client, db, name="Leo Applicant", email="leo@example.dev", verify=False)
    unverified_view = client.get(f"/api/v1/projects/{p1['slug']}").json()
    assert unverified_view["roles"][0]["apply_disabled_reason"] == "Verify your email to apply"

    leo = next(u for u in db.tables[User] if u.email == "leo@example.dev")
    leo.email_verified_at = datetime.now(UTC)
    verified_view = client.get(f"/api/v1/projects/{p1['slug']}").json()
    assert verified_view["roles"][0]["apply_eligible"] is True
    assert verified_view["roles"][0]["apply_disabled_reason"] is None

    # Archive & Restore cycle, then soft delete cleanly removes member-free project
    _login_user(client, email="zara@example.dev")
    arch = client.post(f"/api/v1/projects/{p2['id']}/archive", headers={"Origin": ORIGIN})
    assert arch.status_code == 200
    assert arch.json()["status"] == "archived"

    rest = client.post(f"/api/v1/projects/{p2['id']}/restore", headers={"Origin": ORIGIN})
    assert rest.status_code == 200
    assert rest.json()["status"] == "open"

    del_res = client.delete(f"/api/v1/projects/{p2['id']}", headers={"Origin": ORIGIN})
    assert del_res.status_code == 204
    assert client.get(f"/api/v1/projects/{p2['slug']}").status_code == 404
