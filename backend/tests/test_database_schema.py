from __future__ import annotations

import os
import uuid
from collections.abc import Generator
from io import StringIO
from pathlib import Path
from typing import Final

import app.models  # noqa: F401
import pytest
import sqlalchemy as sa
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from app.core.config import get_settings
from app.core.database import Base, check_database_health, get_engine, get_session_factory
from app.models import (
    Application,
    Bookmark,
    Membership,
    Profile,
    Project,
    ProjectRole,
    Review,
    User,
)
from app.scripts.seed import seed_database
from sqlalchemy import Computed, Engine, create_mock_engine, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateIndex, CreateTable

BACKEND_DIR: Final[Path] = Path(__file__).resolve().parents[1]
ALEMBIC_INI_PATH: Final[Path] = BACKEND_DIR / "alembic.ini"

EXPECTED_TABLES: Final[frozenset[str]] = frozenset(
    {
        "users",
        "sessions",
        "email_verification_tokens",
        "password_reset_tokens",
        "audit_logs",
        "profiles",
        "skills",
        "skill_aliases",
        "skill_requests",
        "user_skills",
        "portfolio_items",
        "projects",
        "project_roles",
        "role_skills",
        "bookmarks",
        "applications",
        "invitations",
        "memberships",
        "milestones",
        "tasks",
        "task_comments",
        "discussions",
        "discussion_comments",
        "discussion_reads",
        "activity_events",
        "attachments",
        "notifications",
        "notification_preferences",
        "reviews",
        "reports",
        "interaction_events",
    }
)


def _make_alembic_config(output_buffer: StringIO | None = None) -> Config:
    cfg = Config(str(ALEMBIC_INI_PATH), stdout=output_buffer or StringIO())
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return cfg


def test_all_expected_tables_registered() -> None:
    actual = set(Base.metadata.tables.keys())
    assert actual == EXPECTED_TABLES
    assert len(actual) == 31


def test_global_table_invariants() -> None:
    soft_delete_tables = {
        name for name, table in Base.metadata.tables.items() if "deleted_at" in table.columns
    }
    assert soft_delete_tables == {"users", "projects"}

    for table_name, table in Base.metadata.tables.items():
        pk_cols = list(table.primary_key.columns)
        assert len(pk_cols) == 1, f"{table_name} must have single-column PK"
        assert pk_cols[0].name == "id"
        assert isinstance(pk_cols[0].type, sa.Uuid), f"{table_name}.id must be UUID"

        for ts_col_name in ("created_at", "updated_at"):
            assert ts_col_name in table.columns, f"{table_name} missing {ts_col_name}"
            ts_col = table.columns[ts_col_name]
            assert isinstance(ts_col.type, sa.DateTime)
            assert ts_col.type.timezone is True, f"{table_name}.{ts_col_name} must be tz-aware"
            assert ts_col.nullable is False

        for col in table.columns:
            assert not isinstance(col.type, sa.Enum), f"{table_name}.{col.name} uses native Enum"

        for fk in table.foreign_keys:
            assert fk.ondelete in {"CASCADE", "RESTRICT", "SET NULL"}, (
                f"{table_name}.{fk.parent.name} FK missing explicit ondelete rule"
            )


def test_postgresql_ddl_compiles_for_all_tables_and_indexes() -> None:
    mock_engine = create_mock_engine(
        "postgresql+psycopg://localhost/creatorconnect",
        lambda *_args, **_kwargs: None,
    )
    pg_dialect = mock_engine.dialect
    compiled_tables: dict[str, str] = {}
    compiled_indexes: dict[str, str] = {}

    for table in Base.metadata.sorted_tables:
        ddl = str(CreateTable(table).compile(dialect=pg_dialect))
        compiled_tables[table.name] = ddl
        for index in table.indexes:
            assert index.name is not None
            compiled_indexes[index.name] = str(CreateIndex(index).compile(dialect=pg_dialect))

    assert "cc_join_tags(tags)" in compiled_tables["projects"]
    assert "GENERATED ALWAYS AS" in compiled_tables["projects"]
    assert "USING gin" in compiled_indexes["ix_projects_search_vector"]

    assert "lower(email)" in compiled_indexes["uq_users_email_lower"]
    assert "lower(username)" in compiled_indexes["uq_profiles_username_lower"]
    assert "lower(name)" in compiled_indexes["uq_skills_name_lower"]
    assert "lower(alias)" in compiled_indexes["uq_skill_aliases_alias_lower"]

    assert "WHERE status = 'pending'" in compiled_indexes["uq_invitations_pending_role_invitee"]
    assert (
        "WHERE status IN ('open', 'reviewing')"
        in compiled_indexes["uq_reports_open_reporter_target"]
    )

    search_col = Base.metadata.tables["projects"].columns["search_vector"]
    assert isinstance(search_col.computed, Computed)
    assert search_col.computed.persisted is True


def test_alembic_revision_graph_is_linear_and_reversible() -> None:
    cfg = _make_alembic_config()
    script = ScriptDirectory.from_config(cfg)

    heads = script.get_heads()
    bases = script.get_bases()
    assert heads == ["0006_moderation_hidden_at"]
    assert bases == ["0001_baseline"]

    initial_rev = script.get_revision("0002_initial_schema")
    assert initial_rev is not None
    assert initial_rev.down_revision == "0001_baseline"
    assert initial_rev.module is not None
    assert callable(getattr(initial_rev.module, "upgrade", None))
    assert callable(getattr(initial_rev.module, "downgrade", None))

    auth_rev = script.get_revision("0003_auth_lifecycle_columns")
    assert auth_rev is not None
    assert auth_rev.down_revision == "0002_initial_schema"
    assert auth_rev.module is not None
    assert callable(getattr(auth_rev.module, "upgrade", None))
    assert callable(getattr(auth_rev.module, "downgrade", None))

    profile_rev = script.get_revision("0004_profile_onboarding")
    assert profile_rev is not None
    assert profile_rev.down_revision == "0003_auth_lifecycle_columns"
    assert profile_rev.module is not None
    assert callable(getattr(profile_rev.module, "upgrade", None))
    assert callable(getattr(profile_rev.module, "downgrade", None))

    workspace_rev = script.get_revision("0005_workspace_discussion_reads")
    assert workspace_rev is not None
    assert workspace_rev.down_revision == "0004_profile_onboarding"
    assert workspace_rev.module is not None
    assert callable(getattr(workspace_rev.module, "upgrade", None))
    assert callable(getattr(workspace_rev.module, "downgrade", None))

    moderation_rev = script.get_revision("0006_moderation_hidden_at")
    assert moderation_rev is not None
    assert moderation_rev.down_revision == "0005_workspace_discussion_reads"
    assert moderation_rev.module is not None
    assert callable(getattr(moderation_rev.module, "upgrade", None))
    assert callable(getattr(moderation_rev.module, "downgrade", None))


def test_alembic_offline_sql_upgrade_and_downgrade_generation(
    capsys: pytest.CaptureFixture[str],
) -> None:
    cfg = _make_alembic_config()
    command.upgrade(cfg, "head", sql=True)
    upgrade_sql = capsys.readouterr().out

    assert "CREATE OR REPLACE FUNCTION cc_join_tags(tags text[])" in upgrade_sql
    assert "CREATE TABLE users" in upgrade_sql
    assert "CREATE TABLE projects" in upgrade_sql
    assert "CREATE TABLE reviews" in upgrade_sql
    assert "CREATE INDEX ix_projects_search_vector ON projects USING gin" in upgrade_sql
    assert "ALTER TABLE users ADD COLUMN deletion_scheduled_at" in upgrade_sql
    assert "ALTER TABLE email_verification_tokens ADD COLUMN pending_email" in upgrade_sql
    assert "CREATE TABLE skill_requests" in upgrade_sql
    assert "CREATE TABLE discussion_reads" in upgrade_sql

    command.downgrade(cfg, "head:base", sql=True)
    downgrade_sql = capsys.readouterr().out

    assert "DROP TABLE discussion_reads" in downgrade_sql
    assert "DROP TABLE skill_requests" in downgrade_sql
    assert "ALTER TABLE users DROP COLUMN deletion_scheduled_at" in downgrade_sql
    assert "DROP TABLE reviews" in downgrade_sql
    assert "DROP TABLE projects" in downgrade_sql
    assert "DROP TABLE users" in downgrade_sql
    assert "DROP FUNCTION IF EXISTS cc_join_tags(text[])" in downgrade_sql


@pytest.fixture(scope="module")
def live_pg_engine() -> Generator[Engine, None, None]:
    require_live = os.environ.get("RUN_LIVE_DB_TESTS") == "1"
    db_url = get_settings().database_url
    reachable = check_database_health(db_url)
    if require_live and not reachable:
        pytest.fail("RUN_LIVE_DB_TESTS=1 is set, but PostgreSQL is unreachable.")
    if not reachable:
        pytest.skip(
            "PostgreSQL is not running locally; skipping live DB migration/constraint tests."
        )

    engine = get_engine(db_url)
    yield engine
    engine.dispose()


def test_live_alembic_upgrade_downgrade_upgrade(live_pg_engine: Engine) -> None:
    cfg = _make_alembic_config()
    command.upgrade(cfg, "head")
    assert set(inspect(live_pg_engine).get_table_names()) >= EXPECTED_TABLES

    command.downgrade(cfg, "base")
    remaining = set(inspect(live_pg_engine).get_table_names())
    assert remaining.isdisjoint(EXPECTED_TABLES)

    command.upgrade(cfg, "head")
    assert set(inspect(live_pg_engine).get_table_names()) >= EXPECTED_TABLES


def test_live_schema_constraints_and_fts_enforced(live_pg_engine: Engine) -> None:
    cfg = _make_alembic_config()
    command.upgrade(cfg, "head")

    session_factory = get_session_factory(str(live_pg_engine.url))
    with session_factory() as session:
        owner = User(
            id=uuid.uuid4(),
            email="OwnerCase@Example.DEV",
            password_hash="hash-1",
            role="member",
        )
        applicant = User(
            id=uuid.uuid4(),
            email="applicant@example.dev",
            password_hash="hash-2",
            role="member",
        )
        session.add_all([owner, applicant])
        session.flush()

        # Case-insensitive email uniqueness
        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                User(
                    id=uuid.uuid4(),
                    email="ownercase@example.dev",
                    password_hash="hash-dup",
                    role="member",
                )
            )
            session.flush()

        # Case-insensitive username uniqueness & availability check constraint
        session.add(
            Profile(
                id=uuid.uuid4(),
                user_id=owner.id,
                username="owner_handle",
                full_name="Owner Name",
                availability_hours_per_week=15,
            )
        )
        session.flush()

        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                Profile(
                    id=uuid.uuid4(),
                    user_id=applicant.id,
                    username="owner_handle",
                    full_name="Dup Handle",
                    availability_hours_per_week=10,
                )
            )
            session.flush()

        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                Profile(
                    id=uuid.uuid4(),
                    user_id=applicant.id,
                    username="valid_user",
                    full_name="Out Of Range",
                    availability_hours_per_week=55,
                )
            )
            session.flush()

        # Project FTS generated column
        project = Project(
            id=uuid.uuid4(),
            owner_id=owner.id,
            title="CreatorConnect Campus Search",
            slug=f"campus-search-{uuid.uuid4().hex[:8]}",
            summary="Searchable student project",
            description="Full-text vector verification project",
            category="Civic & Campus",
            stage="prototype",
            status="completed",
            tags=["postgresql", "fts"],
        )
        session.add(project)
        session.flush()

        found_id = session.scalar(
            select(Project.id).where(
                text("search_vector @@ plainto_tsquery('english', 'postgresql')"),
                Project.id == project.id,
            )
        )
        assert found_id == project.id

        # Role slots and filled_count check constraints
        role = ProjectRole(
            id=uuid.uuid4(),
            project_id=project.id,
            title="Backend Dev",
            description="Postgres indexing",
            slots=1,
            filled_count=0,
        )
        session.add(role)
        session.flush()

        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                ProjectRole(
                    id=uuid.uuid4(),
                    project_id=project.id,
                    title="Invalid Fill",
                    description="More filled than slots",
                    slots=1,
                    filled_count=2,
                )
            )
            session.flush()

        # Duplicate application and bookmark constraints
        session.add(
            Application(
                id=uuid.uuid4(),
                role_id=role.id,
                project_id=project.id,
                applicant_id=applicant.id,
                message="Interested",
            )
        )
        session.add(Bookmark(id=uuid.uuid4(), user_id=applicant.id, project_id=project.id))
        session.add(
            Membership(
                id=uuid.uuid4(),
                project_id=project.id,
                user_id=applicant.id,
                role_id=role.id,
            )
        )
        session.flush()

        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                Application(
                    id=uuid.uuid4(),
                    role_id=role.id,
                    project_id=project.id,
                    applicant_id=applicant.id,
                    message="Duplicate",
                )
            )
            session.flush()

        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                Membership(
                    id=uuid.uuid4(),
                    project_id=project.id,
                    user_id=applicant.id,
                    role_id=role.id,
                )
            )
            session.flush()

        # Review self-review check constraint and rating range
        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                Review(
                    id=uuid.uuid4(),
                    project_id=project.id,
                    reviewer_id=owner.id,
                    reviewee_id=owner.id,
                    rating=5,
                )
            )
            session.flush()

        with pytest.raises(IntegrityError), session.begin_nested():
            session.add(
                Review(
                    id=uuid.uuid4(),
                    project_id=project.id,
                    reviewer_id=owner.id,
                    reviewee_id=applicant.id,
                    rating=6,
                )
            )
            session.flush()

        session.rollback()


def test_live_seed_and_idempotent_reset(live_pg_engine: Engine) -> None:
    cfg = _make_alembic_config()
    command.upgrade(cfg, "head")

    session_factory = get_session_factory(str(live_pg_engine.url))
    with session_factory() as session:
        first_run = seed_database(session, reset=True)
        session.commit()

        assert first_run.skipped is False
        assert first_run.skills == 60
        assert first_run.users == 302
        assert first_run.admins == 2
        assert first_run.projects == 80

        second_run = seed_database(session, reset=False)
        assert second_run.skipped is True

        # Reset back cleanly
        third_run = seed_database(session, reset=True)
        session.commit()
        assert third_run.skipped is False
        assert third_run.users == 302
