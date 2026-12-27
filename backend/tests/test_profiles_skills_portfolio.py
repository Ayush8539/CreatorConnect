from __future__ import annotations

import io
import uuid
from collections.abc import Generator, Iterable
from datetime import UTC, datetime, timedelta
from operator import attrgetter
from pathlib import Path
from typing import Any

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import get_db
from app.core.rate_limit import auth_rate_limiter
from app.factory import create_app
from app.models.engagement import Review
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
from app.models.project import Project
from app.models.recruitment import Membership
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


class _ScalarResult:
    def __init__(self, values: list[Any]) -> None:
        self._values = values

    def all(self) -> list[Any]:
        return list(self._values)


class InMemoryProfileSession:
    """In-memory ORM session evaluator supporting Profile, Skill, Portfolio, and People queries."""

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
            Membership: [],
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
        if hasattr(obj, "onboarding_step") and getattr(obj, "onboarding_step", None) is None:
            obj.onboarding_step = 1
        if hasattr(obj, "status") and getattr(obj, "status", None) is None:
            obj.status = "pending"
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
            val = InMemoryProfileSession._resolve_operand(row, inner)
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
            left = InMemoryProfileSession._resolve_operand(row, expr.left)
            right = InMemoryProfileSession._resolve_operand(row, expr.right)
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


def _seed_catalog_skills(db: InMemoryProfileSession) -> list[Skill]:
    specs = (
        ("React", "react", "frontend", ("reactjs",)),
        ("TypeScript", "typescript", "frontend", ("ts",)),
        ("FastAPI", "fastapi", "backend", ()),
        ("PostgreSQL", "postgresql", "backend", ("postgres",)),
        ("Figma", "figma", "design", ()),
    )
    created: list[Skill] = []
    for name, slug, category, aliases in specs:
        skill = Skill(id=uuid.uuid4(), name=name, slug=slug, category=category, is_active=True)
        db.add(skill)
        created.append(skill)
        for alias in aliases:
            db.add(SkillAlias(id=uuid.uuid4(), skill_id=skill.id, alias=alias))
    return created


def _make_png_bytes(*, width: int = 800, height: int = 600, with_exif: bool = False) -> bytes:
    img = Image.new("RGB", (width, height), color=(200, 240, 77))
    buf = io.BytesIO()
    if with_exif:
        exif = Image.Exif()
        exif[0x010F] = "FakeCameraMaker"  # Camera Make EXIF tag
        img.save(buf, format="JPEG", exif=exif.tobytes())
    else:
        img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def profile_env(tmp_path: Path) -> tuple[Settings, InMemoryProfileSession, list[Skill]]:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:pw@localhost:5432/cc",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        allowed_origins=[ORIGIN],
        media_storage_dir=str(tmp_path / "media"),
    )
    db = InMemoryProfileSession()
    skills = _seed_catalog_skills(db)
    return settings, db, skills


@pytest.fixture
def client(
    profile_env: tuple[Settings, InMemoryProfileSession, list[Skill]],
) -> Generator[TestClient, None, None]:
    settings, db, _skills = profile_env
    auth_rate_limiter.reset()
    get_settings.cache_clear()
    app = create_app(settings=settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app, raise_server_exceptions=False) as tc:
        yield tc
    auth_rate_limiter.reset()
    get_settings.cache_clear()


def _register_user(client: TestClient, *, name: str, email: str) -> dict[str, Any]:
    res = client.post(
        "/api/v1/auth/register",
        headers={"Origin": ORIGIN},
        json={"full_name": name, "email": email, "password": "StrongCreator!2026"},
    )
    assert res.status_code == 201
    return dict(res.json())


def test_profile_edit_validation_username_cooldown_and_completeness(
    client: TestClient,
    profile_env: tuple[Settings, InMemoryProfileSession, list[Skill]],
) -> None:
    _settings, db, skills = profile_env
    _register_user(client, name="Maya Chen", email="maya@example.dev")

    me_res = client.get("/api/v1/profiles/me")
    assert me_res.status_code == 200
    assert me_res.json()["profile_completeness"] == 0
    assert len(me_res.json()["completeness_next_steps"]) == 6

    # Check username availability endpoint (reserved, invalid format, available)
    assert (
        client.get("/api/v1/profiles/username-available?username=admin").json()["available"]
        is False
    )
    assert (
        client.get("/api/v1/profiles/username-available?username=a!").json()["available"] is False
    )
    assert (
        client.get("/api/v1/profiles/username-available?username=maya_builds").json()["available"]
        is True
    )

    # Reject dangerous link scheme (javascript:) and reserved username
    bad_update = client.put(
        "/api/v1/profiles/me",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Maya Chen",
            "username": "maya_builds",
            "links": {"website": "javascript:alert(1)"},
        },
    )
    assert bad_update.status_code == 422

    # Valid profile update renames username and adds headline + bio + links => 45% completeness
    good_update = client.put(
        "/api/v1/profiles/me",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Maya Chen",
            "username": "maya_builds",
            "headline": "Full-stack TypeScript and FastAPI builder",
            "bio": "Love shipping crisp tools.\nOpen for weekend hackathons.",
            "location": "Bengaluru, IN",
            "experience_level": "intermediate",
            "availability_hours_per_week": 16,
            "open_to_collaborate": True,
            "interests": ["EdTech", "Open Source", "edtech"],
            "links": {"github": "https://github.com/maya-builds"},
            "collaboration_goal": "both",
        },
    )
    assert good_update.status_code == 200
    updated = good_update.json()
    assert updated["username"] == "maya_builds"
    assert updated["interests"] == ["EdTech", "Open Source"]
    assert updated["profile_completeness"] == 45
    assert updated["can_change_username"] is False

    # Second username rename within 30 days returns 409 cooldown
    cooldown_err = client.put(
        "/api/v1/profiles/me",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Maya Chen",
            "username": "maya_two",
            "links": {},
        },
    )
    assert cooldown_err.status_code == 409
    assert cooldown_err.json()["error"]["code"] == "username_change_cooldown"

    # Simulate > 30 days passing unlocks username change
    db.tables[Profile][0].username_changed_at = datetime.now(UTC) - timedelta(days=31)
    unlocked = client.put(
        "/api/v1/profiles/me",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Maya Chen",
            "username": "maya_two",
            "headline": "Full-stack TypeScript and FastAPI builder",
            "bio": "Love shipping crisp tools.",
            "links": {"github": "https://github.com/maya-builds"},
        },
    )
    assert unlocked.status_code == 200
    assert unlocked.json()["username"] == "maya_two"

    # Add 3 skills (+25 pts -> 70%)
    skill_res = client.put(
        "/api/v1/profiles/me/skills",
        headers={"Origin": ORIGIN},
        json={
            "skills": [
                {"skill_id": str(skills[0].id), "proficiency": 4, "years_experience": "2.5"},
                {"skill_id": str(skills[1].id), "proficiency": 5, "years_experience": "3.0"},
                {"skill_id": str(skills[2].id), "proficiency": 3, "years_experience": "1.5"},
            ]
        },
    )
    assert skill_res.status_code == 200
    assert skill_res.json()["profile_completeness"] == 70


def test_avatar_upload_crops_resizes_strips_exif_and_rejects_bad_files(
    client: TestClient,
    profile_env: tuple[Settings, InMemoryProfileSession, list[Skill]],
) -> None:
    settings, _db, _skills = profile_env
    _register_user(client, name="Rohan Das", email="rohan@example.dev")

    # Spoofed non-image bytes with image/png mime fails safely
    bad_upload = client.post(
        "/api/v1/profiles/me/avatar",
        headers={"Origin": ORIGIN},
        files={"file": ("evil.png", b"<script>alert(1)</script>", "image/png")},
    )
    assert bad_upload.status_code == 422
    assert bad_upload.json()["error"]["code"] == "invalid_image"

    # Upload > 2MB fails cleanly
    too_big = client.post(
        "/api/v1/profiles/me/avatar",
        headers={"Origin": ORIGIN},
        files={"file": ("huge.png", b"x" * (2 * 1024 * 1024 + 10), "image/png")},
    )
    assert too_big.status_code == 422
    assert too_big.json()["error"]["code"] == "file_too_large"

    # Real JPEG with EXIF metadata is cropped to 400x400 WebP without EXIF
    jpeg_with_exif = _make_png_bytes(width=900, height=600, with_exif=True)
    ok_upload = client.post(
        "/api/v1/profiles/me/avatar",
        headers={"Origin": ORIGIN},
        files={"file": ("avatar.jpg", jpeg_with_exif, "image/jpeg")},
        data={"crop_x": "0.5", "crop_y": "0.5", "crop_size": "0.8"},
    )
    assert ok_upload.status_code == 200
    payload = ok_upload.json()
    assert payload["width"] == 400
    assert payload["height"] == 400
    assert payload["profile_completeness"] == 15
    assert payload["url"].startswith("/api/v1/media/avatars/")

    # Stored file has zero EXIF tags and can be fetched with nosniff header
    filename = payload["url"].rsplit("/", 1)[1]
    stored_path = Path(settings.media_storage_dir) / "avatars" / filename
    with Image.open(stored_path) as saved_img:
        assert saved_img.size == (400, 400)
        assert len(saved_img.getexif()) == 0

    fetched = client.get(payload["url"])
    assert fetched.status_code == 200
    assert fetched.headers["x-content-type-options"] == "nosniff"

    # Path traversal blocked
    assert client.get("/api/v1/media/avatars/..%2Fsecret.webp").status_code == 404

    # Deleting avatar removes file and resets completeness points
    del_res = client.delete("/api/v1/profiles/me/avatar", headers={"Origin": ORIGIN})
    assert del_res.status_code == 200
    assert del_res.json()["avatar_url"] is None
    assert del_res.json()["profile_completeness"] == 0


def test_skills_alias_search_suggest_and_portfolio_lifecycle(
    client: TestClient,
    profile_env: tuple[Settings, InMemoryProfileSession, list[Skill]],
) -> None:
    _settings, db, _skills = profile_env
    user_data = _register_user(client, name="Klara Sato", email="klara@example.dev")
    uid = uuid.UUID(user_data["id"])

    # Search by alias ("ts" -> TypeScript, "reactjs" -> React)
    ts_res = client.get("/api/v1/skills?q=ts")
    assert ts_res.status_code == 200
    assert any(item["name"] == "TypeScript" for item in ts_res.json()["items"])

    # Suggest missing skill queues SkillRequest and blocks duplicate
    sug_ok = client.post(
        "/api/v1/skills/requests",
        headers={"Origin": ORIGIN},
        json={"name": "Rust", "category": "backend", "notes": "For systems projects"},
    )
    assert sug_ok.status_code == 201
    assert sug_ok.json()["status"] == "pending"

    sug_dup = client.post(
        "/api/v1/skills/requests",
        headers={"Origin": ORIGIN},
        json={"name": "typescript", "category": "frontend"},
    )
    assert sug_dup.status_code == 409

    # Completed CreatorConnect project appears in prefill list and links to portfolio
    comp_proj = Project(
        id=uuid.uuid4(),
        owner_id=uid,
        title="Campus Transit Map",
        slug="campus-transit-map",
        summary="Live campus shuttle tracker.",
        category="Civic & Campus",
        stage="launched",
        status="completed",
        repository_url="https://github.com/klara/transit",
        website_url="https://transit.example.dev",
        tags=["maps", "typescript"],
        completed_at=datetime.now(UTC) - timedelta(days=3),
    )
    db.add(comp_proj)

    prefills = client.get("/api/v1/profiles/me/completed-projects")
    assert prefills.status_code == 200
    assert prefills.json()[0]["id"] == str(comp_proj.id)

    # Portfolio image upload + CRUD + reorder + limit 12
    img_res = client.post(
        "/api/v1/portfolio/images",
        headers={"Origin": ORIGIN},
        files={"file": ("shot.png", _make_png_bytes(width=400, height=300), "image/png")},
    )
    assert img_res.status_code == 200
    img_url = img_res.json()["url"]

    created_ids: list[str] = []
    for idx in range(12):
        p_res = client.post(
            "/api/v1/portfolio",
            headers={"Origin": ORIGIN},
            json={
                "title": f"Work {idx + 1}",
                "description": "Clean implementation with tests.",
                "project_url": "https://demo.example.dev",
                "image_urls": [img_url] if idx == 0 else [],
                "tags": ["TypeScript", "FastAPI"],
                "linked_project_id": str(comp_proj.id) if idx == 0 else None,
            },
        )
        assert p_res.status_code == 201
        created_ids.append(p_res.json()["id"])

    assert client.get("/api/v1/profiles/me").json()["profile_completeness"] == 15

    # 13th item hits limit 12
    limit_res = client.post(
        "/api/v1/portfolio",
        headers={"Origin": ORIGIN},
        json={"title": "Work 13"},
    )
    assert limit_res.status_code == 409

    # Reorder reverses display_order cleanly
    reversed_ids = list(reversed(created_ids))
    reordered = client.put(
        "/api/v1/portfolio/reorder",
        headers={"Origin": ORIGIN},
        json={"ordered_ids": reversed_ids},
    )
    assert reordered.status_code == 200
    assert [item["id"] for item in reordered.json()] == reversed_ids

    # Delete all removes completeness bonus cleanly
    for item_id in created_ids:
        assert (
            client.delete(f"/api/v1/portfolio/{item_id}", headers={"Origin": ORIGIN}).status_code
            == 204
        )
    assert client.get("/api/v1/profiles/me").json()["profile_completeness"] == 0


def test_onboarding_public_profile_privacy_and_people_directory(
    client: TestClient,
    profile_env: tuple[Settings, InMemoryProfileSession, list[Skill]],
) -> None:
    _settings, db, skills = profile_env

    # Register Creator 1 (open to collaborate) and complete onboarding
    u1 = _register_user(client, name="Aarav Mehta", email="aarav@example.dev")
    onboard = client.patch(
        "/api/v1/profiles/me/onboarding",
        headers={"Origin": ORIGIN},
        json={
            "headline": "Backend & PostgreSQL architect",
            "location": "Pune, IN",
            "experience_level": "advanced",
            "availability_hours_per_week": 25,
            "interests": ["Developer Tools", "Open Source"],
            "collaboration_goal": "find_teammates",
            "onboarding_step": 5,
            "completed": True,
        },
    )
    assert onboard.status_code == 200
    assert onboard.json()["onboarding_completed_at"] is not None

    client.put(
        "/api/v1/profiles/me",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Aarav Mehta",
            "username": u1["profile"]["username"],
            "headline": "Backend & PostgreSQL architect",
            "bio": "Building reliable backend systems.",
            "location": "Pune, IN",
            "experience_level": "advanced",
            "availability_hours_per_week": 25,
            "open_to_collaborate": True,
            "links": {"github": "https://github.com/aarav-m"},
        },
    )
    client.put(
        "/api/v1/profiles/me/skills",
        headers={"Origin": ORIGIN},
        json={"skills": [{"skill_id": str(skills[3].id), "proficiency": 5}]},
    )
    client.post(
        "/api/v1/portfolio",
        headers={"Origin": ORIGIN},
        json={"title": "Query Optimizer", "project_url": "https://qo.example.dev"},
    )

    # Logout and inspect Public Profile as logged-out visitor (limited preview, zero email leak)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN})
    anon_pub = client.get(f"/api/v1/profiles/{u1['profile']['username']}")
    assert anon_pub.status_code == 200
    anon_data = anon_pub.json()
    assert "email" not in anon_data
    assert anon_data["is_authenticated_view"] is False
    assert anon_data["is_limited_preview"] is True
    assert anon_data["links"] == {}
    assert anon_data["portfolio_items"][0]["project_url"] is None

    # Register Creator 2 (NOT open to collaborate -> hidden from People directory!)
    u2 = _register_user(client, name="Priya Sen", email="priya@example.dev")
    client.put(
        "/api/v1/profiles/me",
        headers={"Origin": ORIGIN},
        json={
            "full_name": "Priya Sen",
            "username": u2["profile"]["username"],
            "open_to_collaborate": False,
        },
    )

    # Signed-in Creator 2 views Aarav's public profile -> full unredacted links & portfolio
    auth_pub = client.get(f"/api/v1/profiles/{u1['profile']['username']}")
    assert auth_pub.status_code == 200
    auth_data = auth_pub.json()
    assert "email" not in auth_data
    assert auth_data["is_authenticated_view"] is True
    assert auth_data["is_limited_preview"] is False
    assert auth_data["links"]["github"] == "https://github.com/aarav-m"
    assert auth_data["portfolio_items"][0]["project_url"] == "https://qo.example.dev"

    # People directory includes Aarav (open=True), hides Priya (open=False),
    # and supports skill alias filters
    people_all = client.get("/api/v1/people")
    assert people_all.status_code == 200
    assert people_all.json()["total"] == 1
    assert people_all.json()["items"][0]["username"] == u1["profile"]["username"]

    by_alias = client.get("/api/v1/people?skill=postgres&experience_level=advanced&min_hours=20")
    assert by_alias.status_code == 200
    assert by_alias.json()["total"] == 1

    none_match = client.get("/api/v1/people?skill=figma")
    assert none_match.status_code == 200
    assert none_match.json()["total"] == 0

    # Mark Aarav inactive -> public profile returns 404
    db.tables[User][0].is_active = False
    assert client.get(f"/api/v1/profiles/{u1['profile']['username']}").status_code == 404
