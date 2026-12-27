from __future__ import annotations

import re
import uuid
from typing import Any

from app.models import Skill
from app.models.profile import SKILL_CATEGORIES
from app.scripts.seed import (
    DEV_PLACEHOLDER_PASSWORD_HASH,
    SeedDataset,
    build_seed_dataset,
    reset_database,
    seed_database,
)
from app.scripts.seed import (
    main as seed_main,
)


class _RecordingSession:
    """Minimal synchronous Session double verifying order, truncation, and idempotency."""

    def __init__(self, *, existing_count: int = 0) -> None:
        self.existing_count = existing_count
        self.executed_sql: list[str] = []
        self.added_batches: list[list[object]] = []
        self.flushes = 0
        self.commits = 0

    def __enter__(self) -> _RecordingSession:
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def scalar(self, _stmt: Any) -> int:
        return self.existing_count

    def execute(self, stmt: Any) -> None:
        self.executed_sql.append(str(stmt))

    def add_all(self, items: list[Any]) -> None:
        self.added_batches.append(list(items))

    def flush(self) -> None:
        self.flushes += 1

    def commit(self) -> None:
        self.commits += 1


def test_seed_dataset_counts_and_determinism() -> None:
    dataset_a: SeedDataset = build_seed_dataset()
    dataset_b: SeedDataset = build_seed_dataset()

    assert len(dataset_a.skills) == 60
    assert len(dataset_a.skill_aliases) == 20
    assert {s.category for s in dataset_a.skills} == set(SKILL_CATEGORIES)

    admins = [u for u in dataset_a.users if u.role == "admin"]
    members = [u for u in dataset_a.users if u.role == "member"]
    assert len(admins) == 2
    assert len(members) == 300
    assert len(dataset_a.users) == 302
    assert len(dataset_a.profiles) == 302

    assert len(dataset_a.projects) == 80
    assert {p.status for p in dataset_a.projects} == {
        "open",
        "in_progress",
        "completed",
        "draft",
        "archived",
    }

    assert [u.id for u in dataset_a.users] == [u.id for u in dataset_b.users]
    assert [p.id for p in dataset_a.projects] == [p.id for p in dataset_b.projects]


def test_seed_dataset_identity_and_profile_invariants() -> None:
    dataset = build_seed_dataset()
    username_pattern = re.compile(r"^[a-z0-9_-]+$")

    emails = [u.email.lower() for u in dataset.users]
    assert len(emails) == len(set(emails))
    assert all(u.password_hash == DEV_PLACEHOLDER_PASSWORD_HASH for u in dataset.users)

    usernames = [p.username.lower() for p in dataset.profiles]
    assert len(usernames) == len(set(usernames))
    for profile in dataset.profiles:
        assert 3 <= len(profile.username) <= 30
        assert username_pattern.match(profile.username)
        assert 1 <= profile.availability_hours_per_week <= 40
        assert 0 <= profile.profile_completeness <= 100
        assert profile.experience_level in {"beginner", "intermediate", "advanced"}
        assert profile.bio is None or len(profile.bio) <= 1000

    skill_pairs: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for us in dataset.user_skills:
        pair = (us.user_id, us.skill_id)
        assert pair not in skill_pairs
        skill_pairs.add(pair)
        assert 1 <= us.proficiency <= 5
        assert 0 <= float(us.years_experience) <= 50


def test_seed_dataset_recruitment_and_workspace_invariants() -> None:
    dataset = build_seed_dataset()

    project_by_id = {p.id: p for p in dataset.projects}
    role_by_id = {r.id: r for r in dataset.project_roles}

    assert len({p.slug for p in dataset.projects}) == len(dataset.projects)

    # Every project has an owner membership; no duplicate (project_id, user_id)
    membership_pairs: set[tuple[uuid.UUID, uuid.UUID]] = set()
    role_fill_counts: dict[uuid.UUID, int] = {r.id: 0 for r in dataset.project_roles}
    members_by_project: dict[uuid.UUID, set[uuid.UUID]] = {}

    for m in dataset.memberships:
        pair = (m.project_id, m.user_id)
        assert pair not in membership_pairs
        membership_pairs.add(pair)
        members_by_project.setdefault(m.project_id, set()).add(m.user_id)
        if not m.is_owner and m.role_id is not None:
            role_fill_counts[m.role_id] += 1

    for project in dataset.projects:
        assert (project.id, project.owner_id) in membership_pairs

    for role in dataset.project_roles:
        assert role.slots >= 1
        assert 0 <= role.filled_count <= role.slots
        assert role.filled_count == role_fill_counts[role.id]

    app_pairs: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for app in dataset.applications:
        pair = (app.role_id, app.applicant_id)
        assert pair not in app_pairs
        app_pairs.add(pair)
        assert app.project_id == role_by_id[app.role_id].project_id
        assert app.applicant_id != project_by_id[app.project_id].owner_id

    pending_invites: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for inv in dataset.invitations:
        if inv.status == "pending":
            pair = (inv.role_id, inv.invitee_id)
            assert pair not in pending_invites
            pending_invites.add(pair)

    review_keys: set[tuple[uuid.UUID, uuid.UUID, uuid.UUID]] = set()
    for review in dataset.reviews:
        proj = project_by_id[review.project_id]
        assert proj.status == "completed"
        assert review.reviewer_id != review.reviewee_id
        assert review.reviewer_id in members_by_project[proj.id]
        assert review.reviewee_id in members_by_project[proj.id]
        assert 1 <= review.rating <= 5
        key = (review.project_id, review.reviewer_id, review.reviewee_id)
        assert key not in review_keys
        review_keys.add(key)


def test_seed_database_idempotent_and_reset_paths(monkeypatch: Any) -> None:
    populated_session = _RecordingSession(existing_count=10)
    skipped_summary = seed_database(populated_session, reset=False)  # type: ignore[arg-type]
    assert skipped_summary.skipped is True
    assert not populated_session.added_batches

    empty_session = _RecordingSession(existing_count=0)
    created_summary = seed_database(empty_session, reset=False)  # type: ignore[arg-type]
    assert created_summary.skipped is False
    assert created_summary.skills == 60
    assert created_summary.users == 302
    assert created_summary.projects == 80
    assert empty_session.flushes == 5
    flattened = [obj for batch in empty_session.added_batches for obj in batch]
    assert sum(1 for obj in flattened if isinstance(obj, Skill)) == 60

    reset_session = _RecordingSession(existing_count=50)
    reset_summary = seed_database(reset_session, reset=True)  # type: ignore[arg-type]
    assert reset_summary.skipped is False
    assert len(reset_session.executed_sql) == 1
    assert "TRUNCATE TABLE" in reset_session.executed_sql[0]
    assert "RESTART IDENTITY CASCADE" in reset_session.executed_sql[0]

    # Standalone reset helper check
    standalone_session = _RecordingSession()
    reset_database(standalone_session)  # type: ignore[arg-type]
    assert len(standalone_session.executed_sql) == 1

    # CLI entrypoint smoke test
    cli_session = _RecordingSession(existing_count=0)
    monkeypatch.setattr("app.scripts.seed.get_session_factory", lambda: lambda: cli_session)
    exit_code = seed_main(["--reset"])
    assert exit_code == 0
    assert cli_session.commits == 1
