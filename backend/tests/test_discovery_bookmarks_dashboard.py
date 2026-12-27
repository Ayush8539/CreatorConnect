from __future__ import annotations

import uuid
from collections.abc import Generator, Iterable
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from operator import attrgetter
from pathlib import Path
from typing import Any

import pytest
from app.core.config import Settings, get_settings
from app.core.dependencies import get_db
from app.core.rate_limit import auth_rate_limiter
from app.factory import create_app
from app.models.collaboration import ActivityEvent, Milestone, Task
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


class InMemoryDiscoverySession:
    """In-memory ORM evaluator supporting discovery, bookmarks, tasks, and dashboards."""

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
            Milestone: [],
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
        if isinstance(obj, Task) and getattr(obj, "position", None) is None:
            obj.position = Decimal("1000.0")
        if isinstance(obj, Milestone) and getattr(obj, "status", None) is None:
            obj.status = "open"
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
            val = InMemoryDiscoverySession._resolve_operand(row, inner)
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
            left = InMemoryDiscoverySession._resolve_operand(row, expr.left)
            right = InMemoryDiscoverySession._resolve_operand(row, expr.right)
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


def _seed_skills(db: InMemoryDiscoverySession) -> dict[str, Skill]:
    specs = (
        ("React", "react", "frontend", ("reactjs",)),
        ("TypeScript", "typescript", "frontend", ("ts",)),
        ("FastAPI", "fastapi", "backend", ()),
        ("PostgreSQL", "postgresql", "backend", ("postgres",)),
        ("Figma", "figma", "design", ()),
        ("Python", "python", "backend", ()),
    )
    out: dict[str, Skill] = {}
    for name, slug, category, aliases in specs:
        sk = Skill(id=uuid.uuid4(), name=name, slug=slug, category=category, is_active=True)
        db.add(sk)
        out[slug] = sk
        for alias in aliases:
            db.add(SkillAlias(id=uuid.uuid4(), skill_id=sk.id, alias=alias))
    return out


def _seed_creator(
    db: InMemoryDiscoverySession,
    *,
    email: str,
    username: str,
    full_name: str,
    verified: bool = True,
) -> User:
    from app.core.security import hash_password

    now = datetime.now(UTC)
    user = User(
        id=uuid.uuid4(),
        email=email,
        password_hash=hash_password("StrongCreator!2026"),
        role="member",
        is_active=True,
        email_verified_at=now if verified else None,
        created_at=now,
    )
    db.add(user)
    db.add(
        Profile(
            id=uuid.uuid4(),
            user_id=user.id,
            username=username,
            full_name=full_name,
            headline=f"{full_name} builds collaborative software",
            experience_level="intermediate",
            availability_hours_per_week=15,
            open_to_collaborate=True,
            profile_completeness=65,
        )
    )
    return user


def _seed_project(
    db: InMemoryDiscoverySession,
    *,
    owner: User,
    title: str,
    slug: str,
    summary: str,
    description: str,
    category: str,
    stage: str,
    status: str = "open",
    is_remote: bool = True,
    location: str | None = None,
    weekly_hours: int = 10,
    tags: list[str] | None = None,
    published_at: datetime | None = None,
    roles: list[dict[str, Any]] | None = None,
) -> tuple[Project, list[ProjectRole]]:
    now = datetime.now(UTC)
    proj = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title=title,
        slug=slug,
        summary=summary,
        description=description,
        category=category,
        stage=stage,
        status=status,
        is_remote=is_remote,
        location=location,
        weekly_commitment_hours=weekly_hours,
        tags=tags or [],
        published_at=published_at if status != "draft" else None,
        created_at=published_at or now,
    )
    db.add(proj)
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=proj.id,
            user_id=owner.id,
            role_id=None,
            is_owner=True,
            joined_at=now,
        )
    )
    created_roles: list[ProjectRole] = []
    for rspec in roles or []:
        role = ProjectRole(
            id=uuid.uuid4(),
            project_id=proj.id,
            title=rspec["title"],
            description=rspec.get("description", "Role responsibilities"),
            slots=rspec.get("slots", 1),
            filled_count=rspec.get("filled_count", 0),
            experience_level=rspec.get("experience_level", "intermediate"),
            is_open=rspec.get("is_open", True),
        )
        db.add(role)
        created_roles.append(role)
        for skill_id, importance in rspec.get("skills", []):
            db.add(
                RoleSkill(
                    id=uuid.uuid4(),
                    role_id=role.id,
                    skill_id=skill_id,
                    importance=importance,
                )
            )
    return proj, created_roles


@pytest.fixture
def discovery_env(tmp_path: Path) -> tuple[Settings, InMemoryDiscoverySession, dict[str, Skill]]:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgresql+psycopg://creatorconnect:pw@localhost:5432/cc",
        jwt_secret_key="test-secret-key-minimum-16-chars",
        allowed_origins=[ORIGIN],
        media_storage_dir=str(tmp_path / "media"),
    )
    db = InMemoryDiscoverySession()
    skills = _seed_skills(db)
    return settings, db, skills


@pytest.fixture
def client(
    discovery_env: tuple[Settings, InMemoryDiscoverySession, dict[str, Skill]],
) -> Generator[TestClient, None, None]:
    settings, db, _skills = discovery_env
    auth_rate_limiter.reset()
    get_settings.cache_clear()
    app = create_app(settings=settings)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app, raise_server_exceptions=False) as tc:
        yield tc
    auth_rate_limiter.reset()
    get_settings.cache_clear()


def _login(client: TestClient, email: str) -> None:
    client.cookies.clear()
    res = client.post(
        "/api/v1/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": "StrongCreator!2026"},
    )
    assert res.status_code == 200


def test_search_filters_sorting_overlap_and_privacy_rules(
    client: TestClient,
    discovery_env: tuple[Settings, InMemoryDiscoverySession, dict[str, Skill]],
) -> None:
    _settings, db, skills = discovery_env
    now = datetime.now(UTC)

    alice = _seed_creator(
        db, email="alice@example.dev", username="alice_dev", full_name="Alice Dev"
    )
    bob = _seed_creator(db, email="bob@example.dev", username="bob_maker", full_name="Bob Maker")
    viewer = _seed_creator(
        db, email="viewer@example.dev", username="viewer_me", full_name="Viewer Me"
    )

    # Viewer knows React + TypeScript + PostgreSQL
    for slug in ("react", "typescript", "postgresql"):
        db.add(
            UserSkill(
                id=uuid.uuid4(),
                user_id=viewer.id,
                skill_id=skills[slug].id,
                proficiency=4,
                years_experience=Decimal("2.0"),
            )
        )

    # P1: open remote EdTech with React + TypeScript, partial-word + role title searchable
    p1, _r1 = _seed_project(
        db,
        owner=alice,
        title="Campus Study Planner",
        slug="campus-study-planner",
        summary="Organize shared study sessions and lecture decks cleanly.",
        description="Open source planner with **accessible design** and milestone calendars." * 3,
        category="EdTech",
        stage="prototype",
        status="open",
        is_remote=True,
        weekly_hours=12,
        tags=["campus", "study"],
        published_at=now - timedelta(hours=6),
        roles=[
            {
                "title": "Frontend Accessibility Lead",
                "slots": 2,
                "filled_count": 0,
                "experience_level": "intermediate",
                "skills": [
                    (skills["react"].id, "required"),
                    (skills["typescript"].id, "required"),
                ],
            }
        ],
    )

    # P2: open on-site Civic & Campus with React + Figma, posted 10 days ago, bookmark count=2
    p2, _r2 = _seed_project(
        db,
        owner=bob,
        title="Neighborhood Transit Map",
        slug="neighborhood-transit-map",
        summary="Real-time local bus alerts built in civic workshops.",
        description='Designed with "open source" geospatial tooling and citizen feedback.' * 3,
        category="Civic & Campus",
        stage="building",
        status="open",
        is_remote=False,
        location="Pune, IN",
        weekly_hours=6,
        tags=["transit", "civic"],
        published_at=now - timedelta(days=10),
        roles=[
            {
                "title": "UI Prototyper",
                "slots": 1,
                "filled_count": 0,
                "experience_level": "beginner",
                "skills": [
                    (skills["react"].id, "required"),
                    (skills["figma"].id, "nice_to_have"),
                ],
            }
        ],
    )
    # Two bookmarks on P2 -> tests most_bookmarked sorting & private bookmark counts
    db.add(Bookmark(id=uuid.uuid4(), user_id=alice.id, project_id=p2.id))
    db.add(Bookmark(id=uuid.uuid4(), user_id=bob.id, project_id=p2.id))

    # P3: in_progress (all roles filled) -> only shows when has_open_roles=false
    _p3, _r3 = _seed_project(
        db,
        owner=alice,
        title="Shipped Audio Synth",
        slug="shipped-audio-synth",
        summary="Browser WebAudio modular synth actively under construction.",
        description="Deep audio DSP synthesis toolkit with custom rack patches." * 3,
        category="Games",
        stage="building",
        status="in_progress",
        is_remote=True,
        weekly_hours=15,
        published_at=now - timedelta(days=2),
        roles=[
            {
                "title": "DSP Engineer",
                "slots": 1,
                "filled_count": 1,
                "experience_level": "advanced",
                "is_open": False,
                "skills": [(skills["typescript"].id, "required")],
            }
        ],
    )

    # P4: hidden draft (must never appear in discovery)
    _seed_project(
        db,
        owner=bob,
        title="Secret Unreleased Draft",
        slug="secret-unreleased-draft",
        summary="Private draft never exposed in search results.",
        description="Confidential outline for internal testing." * 5,
        category="EdTech",
        stage="idea",
        status="draft",
        roles=[
            {
                "title": "Engineer",
                "slots": 1,
                "skills": [(skills["react"].id, "required")],
            }
        ],
    )

    # 1. Anonymous default search -> only open projects with unfilled open roles; drafts excluded
    res_all = client.get("/api/v1/projects")
    assert res_all.status_code == 200
    body_all = res_all.json()
    assert body_all["total"] == 2
    slugs = [item["slug"] for item in body_all["items"]]
    assert slugs == ["campus-study-planner", "neighborhood-transit-map"]
    assert body_all["items"][0]["matched_skills_count"] is None
    assert "bookmark_count" not in body_all["items"][0]

    # 2. has_open_roles=false reveals in_progress project too
    res_closed = client.get("/api/v1/projects?has_open_roles=false")
    assert res_closed.status_code == 200
    assert res_closed.json()["total"] == 3

    # 3. Partial-word + role-title keyword search
    assert client.get("/api/v1/projects?q=accessibility").json()["items"][0]["slug"] == p1.slug
    assert client.get('/api/v1/projects?q="open source"').json()["total"] == 2
    assert client.get("/api/v1/projects?q=transit").json()["items"][0]["slug"] == p2.slug

    # 4. Skills multi-select: any vs all (using alias reactjs)
    any_skills = client.get("/api/v1/projects?skills=reactjs,figma&skill_mode=any").json()
    all_skills = client.get("/api/v1/projects?skills=reactjs,figma&skill_mode=all").json()
    assert any_skills["total"] == 2
    assert all_skills["total"] == 1
    assert all_skills["items"][0]["slug"] == p2.slug

    # 5. Category, stage, remote, hours, posted_within filters
    assert client.get("/api/v1/projects?remote=false").json()["items"][0]["slug"] == p2.slug
    assert client.get("/api/v1/projects?posted_within=24h").json()["total"] == 1
    assert client.get("/api/v1/projects?min_hours=10&max_hours=14").json()["total"] == 1
    assert (
        client.get("/api/v1/projects?experience_level=beginner").json()["items"][0]["slug"]
        == p2.slug
    )

    # 6. Most bookmarked sort ranks P2 first without leaking bookmark count
    most_bm = client.get("/api/v1/projects?sort=most_bookmarked").json()
    assert [i["slug"] for i in most_bm["items"]] == [p2.slug, p1.slug]
    assert "bookmark_count" not in most_bm["items"][0]

    # 7. Facets endpoint returns accurate counts
    facets = client.get("/api/v1/projects/facets").json()
    assert facets["remote_count"] == 2
    assert facets["onsite_count"] == 1

    # 8. Authenticated Best Match sort ranks P1 (matches React + TypeScript = 2) before P2 (1)
    _login(client, "viewer@example.dev")
    best_match = client.get("/api/v1/projects?sort=best_match").json()
    assert [i["slug"] for i in best_match["items"]] == [p1.slug, p2.slug]
    assert best_match["items"][0]["matched_skills_count"] == 2
    assert best_match["items"][1]["matched_skills_count"] == 1

    # 9. Search and public profile view queued background InteractionEvents
    client.get("/api/v1/profiles/alice_dev")
    search_events = [ev for ev in db.tables[InteractionEvent] if ev.event_type == "search"]
    profile_events = [ev for ev in db.tables[InteractionEvent] if ev.event_type == "profile_view"]
    assert len(search_events) >= 1
    assert len(profile_events) == 1
    assert profile_events[0].user_id == viewer.id


def test_bookmarks_dashboard_suggestions_and_trending_flow(
    client: TestClient,
    discovery_env: tuple[Settings, InMemoryDiscoverySession, dict[str, Skill]],
) -> None:
    _settings, db, skills = discovery_env
    now = datetime.now(UTC)

    alice = _seed_creator(
        db, email="alice@example.dev", username="alice_lead", full_name="Alice Lead"
    )
    me = _seed_creator(db, email="me@example.dev", username="me_creator", full_name="Me Creator")

    # My skills: React + FastAPI
    db.add(
        UserSkill(
            id=uuid.uuid4(),
            user_id=me.id,
            skill_id=skills["react"].id,
            proficiency=5,
            years_experience=Decimal("3.0"),
        )
    )
    db.add(
        UserSkill(
            id=uuid.uuid4(),
            user_id=me.id,
            skill_id=skills["fastapi"].id,
            proficiency=4,
            years_experience=Decimal("2.0"),
        )
    )

    # My draft + owned open project with a pending application (Continue & OwnerPending)
    _draft, _ = _seed_project(
        db,
        owner=me,
        title="My Half Written Idea",
        slug="my-half-written-idea",
        summary="Draft project waiting for final polish before launch.",
        description="Draft overview text.",
        category="Developer Tools",
        stage="idea",
        status="draft",
    )
    owned_open, owned_roles = _seed_project(
        db,
        owner=me,
        title="My Open Repo",
        slug="my-open-repo",
        summary="Active project I own needing one code reviewer.",
        description="Detailed project overview text for contributors." * 3,
        category="Developer Tools",
        stage="mvp" if False else "building",
        status="open",
        published_at=now - timedelta(days=3),
        roles=[
            {
                "title": "Reviewer",
                "slots": 1,
                "skills": [(skills["react"].id, "required")],
            }
        ],
    )
    db.add(
        Application(
            id=uuid.uuid4(),
            project_id=owned_open.id,
            role_id=owned_roles[0].id,
            applicant_id=alice.id,
            message="Would love to review code weekly for this project.",
            status="pending",
        )
    )

    # Project I joined + task due in 2 days (shows in Continue.tasks_due)
    joined_proj, _ = _seed_project(
        db,
        owner=alice,
        title="Active Joined Project",
        slug="active-joined-project",
        summary="Project where I collaborate on weekly milestones.",
        description="Collaborative team workflow description." * 4,
        category="Developer Tools",
        stage="building",
        status="in_progress",
        published_at=now - timedelta(days=4),
    )
    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=joined_proj.id,
            user_id=me.id,
            is_owner=False,
            joined_at=now - timedelta(days=2),
        )
    )
    db.add(
        Task(
            id=uuid.uuid4(),
            project_id=joined_proj.id,
            title="Ship accessible dropdown",
            status="in_progress",
            priority="high",
            created_by=alice.id,
            due_date=date.today() + timedelta(days=2),
        )
    )

    # Project I applied to (excluded from suggested, shown in Continue.pending_applications)
    applied_proj, applied_roles = _seed_project(
        db,
        owner=alice,
        title="Already Applied Build",
        slug="already-applied-build",
        summary="Open project I already sent an application to.",
        description="Already applied project overview text." * 4,
        category="Web Apps",
        stage="prototype",
        status="open",
        published_at=now - timedelta(days=1),
        roles=[
            {
                "title": "React Developer",
                "slots": 1,
                "skills": [(skills["react"].id, "required")],
            }
        ],
    )
    db.add(
        Application(
            id=uuid.uuid4(),
            project_id=applied_proj.id,
            role_id=applied_roles[0].id,
            applicant_id=me.id,
            message="Excited to join this frontend effort.",
            status="pending",
        )
    )

    # High-overlap suggested candidate (2 required matches: React + FastAPI)
    best_sug, _ = _seed_project(
        db,
        owner=alice,
        title="Creator Analytics Engine",
        slug="creator-analytics-engine",
        summary="Telemetry pipeline matching both React and FastAPI skills.",
        description="Rule-based candidate with strong overlap." * 4,
        category="AI & Data",
        stage="prototype",
        status="open",
        published_at=now - timedelta(hours=12),
        roles=[
            {
                "title": "Fullstack Contributor",
                "slots": 2,
                "skills": [
                    (skills["react"].id, "required"),
                    (skills["fastapi"].id, "required"),
                ],
            }
        ],
    )

    # Lower-overlap candidate (1 match) with recent application momentum -> top trending
    lower_sug, lower_roles = _seed_project(
        db,
        owner=alice,
        title="Trending Starter Kit",
        slug="trending-starter-kit",
        summary="Trending open starter kit with recent applicant activity.",
        description="Popular community project overview text." * 4,
        category="Web Apps",
        stage="idea",
        status="open",
        published_at=now - timedelta(days=2),
        roles=[
            {
                "title": "Frontend Contributor",
                "slots": 2,
                "skills": [(skills["react"].id, "required")],
            }
        ],
    )
    for _idx in range(3):
        db.add(
            Application(
                id=uuid.uuid4(),
                project_id=lower_sug.id,
                role_id=lower_roles[0].id,
                applicant_id=alice.id,
                message="Sample recent application for trending momentum.",
                status="withdrawn",
            )
        )

    _login(client, "me@example.dev")

    # 1. Dashboard summary validates every section + exclusion rules
    dash_res = client.get("/api/v1/dashboard")
    assert dash_res.status_code == 200
    dash = dash_res.json()
    assert len(dash["continue_items"]["drafts"]) == 1
    assert len(dash["continue_items"]["tasks_due"]) == 1
    assert len(dash["continue_items"]["pending_applications"]) == 1
    assert len(dash["owner_pending_actions"]) == 1
    assert dash["owner_pending_actions"][0]["pending_count"] == 1

    suggested_slugs = [p["slug"] for p in dash["suggested_projects"]]
    assert suggested_slugs == [best_sug.slug, lower_sug.slug]
    assert owned_open.slug not in suggested_slugs
    assert applied_proj.slug not in suggested_slugs
    assert dash["trending_projects"][0]["slug"] == lower_sug.slug

    # 2. Bookmarking best_sug removes it from Suggested and adds to /bookmarks + project detail
    add_bm = client.post(
        f"/api/v1/projects/{best_sug.id}/bookmark",
        headers={"Origin": ORIGIN},
    )
    assert add_bm.status_code == 200
    assert add_bm.json()["is_bookmarked"] is True

    saved = client.get("/api/v1/bookmarks").json()
    assert [i["slug"] for i in saved["items"]] == [best_sug.slug]

    detail = client.get(f"/api/v1/projects/{best_sug.slug}").json()
    assert detail["is_bookmarked"] is True

    # Dismiss lower_sug -> suggested list becomes empty cleanly
    dismiss_res = client.post(
        f"/api/v1/dashboard/suggestions/{lower_sug.id}/dismiss",
        headers={"Origin": ORIGIN},
    )
    assert dismiss_res.status_code == 204
    dash_after = client.get("/api/v1/dashboard").json()
    assert dash_after["suggested_projects"] == []

    # Remove bookmark -> /bookmarks empties + bookmark events recorded
    del_bm = client.delete(
        f"/api/v1/projects/{best_sug.id}/bookmark",
        headers={"Origin": ORIGIN},
    )
    assert del_bm.status_code == 204
    assert client.get("/api/v1/bookmarks").json()["total"] == 0

    # Suggestion click logs background telemetry
    click_res = client.post(
        "/api/v1/dashboard/clicks",
        headers={"Origin": ORIGIN},
        json={"project_id": str(lower_sug.id), "source": "trending"},
    )
    assert click_res.status_code == 204

    bookmark_events = [ev for ev in db.tables[InteractionEvent] if ev.event_type == "bookmark"]
    click_events = [ev for ev in db.tables[InteractionEvent] if ev.event_type == "suggestion_click"]
    assert len(bookmark_events) == 2
    assert len(click_events) == 1
