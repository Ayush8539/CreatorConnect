from __future__ import annotations

import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final

from fastapi import BackgroundTasks
from sqlalchemy import and_, delete, exists, func, or_, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session as DbSession

from app.core.errors import AppError
from app.jobs.runner import enqueue_interaction_event
from app.models.collaboration import Milestone, Task
from app.models.engagement import InteractionEvent
from app.models.identity import User
from app.models.profile import Profile, Skill, SkillAlias, UserSkill
from app.models.project import Bookmark, Project, ProjectRole, RoleSkill
from app.models.recruitment import Application, Membership
from app.schemas.project import (
    BookmarkedProjectsResponse,
    BookmarkToggleResponse,
    ContinueApplicationItem,
    ContinueTaskItem,
    DashboardContinueSection,
    DashboardSummaryResponse,
    FacetBucket,
    OwnerPendingActionItem,
    PostedWithinWindow,
    ProjectBriefCard,
    ProjectFacetsResponse,
    ProjectOwnerCard,
    ProjectSearchCard,
    ProjectSearchResponse,
    ProjectSort,
    SkillMatchMode,
)

PUBLISHED_VISIBILITIES: Final[tuple[str, ...]] = ("open", "in_progress", "completed")
_QUOTED_PHRASE_RE = re.compile(r'"([^"]+)"')


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_utc(value: datetime | None) -> datetime:
    if value is None:
        return datetime.fromtimestamp(0, tz=UTC)
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _is_postgres(db: DbSession) -> bool:
    bind = getattr(db, "bind", None)
    return isinstance(bind, Engine) and bind.dialect.name == "postgresql"


def _parse_search_terms(q: str | None) -> tuple[list[str], list[str]]:
    """Split search text into quoted exact phrases and individual lowercase tokens."""
    if not q or not q.strip():
        return [], []
    raw = q.strip().lower()
    phrases = [p.strip() for p in _QUOTED_PHRASE_RE.findall(raw) if p.strip()]
    remainder = _QUOTED_PHRASE_RE.sub(" ", raw)
    tokens = [t.strip() for t in re.split(r"[\s,]+", remainder) if t.strip()]
    return phrases, tokens


def _resolve_skill_filter_ids(db: DbSession, raw_skills: list[str] | None) -> list[uuid.UUID]:
    if not raw_skills:
        return []
    tokens: list[str] = []
    for entry in raw_skills:
        for piece in entry.split(","):
            cleaned = piece.strip()
            if cleaned:
                tokens.append(cleaned)
    if not tokens:
        return []

    skills = db.scalars(select(Skill).where(Skill.is_active.is_(True))).all()
    by_slug = {s.slug.lower(): s.id for s in skills}
    by_name = {s.name.lower(): s.id for s in skills}
    aliases = db.scalars(select(SkillAlias)).all()
    by_alias = {a.alias.lower(): a.skill_id for a in aliases}
    valid_ids = {s.id for s in skills}

    resolved: list[uuid.UUID] = []
    for tok in tokens:
        try:
            parsed = uuid.UUID(tok)
            resolved.append(parsed if parsed in valid_ids else uuid.UUID(int=0))
            continue
        except ValueError:
            lowered = tok.lower()
            match = by_slug.get(lowered) or by_alias.get(lowered) or by_name.get(lowered)
            resolved.append(match if match is not None else uuid.UUID(int=0))
    return resolved


def _posted_cutoff(window: PostedWithinWindow | None) -> datetime | None:
    if window is None:
        return None
    now = _utcnow()
    if window == "24h":
        return now - timedelta(hours=24)
    if window == "7d":
        return now - timedelta(days=7)
    return now - timedelta(days=30)


def _pg_filter_project_ids(
    db: DbSession,
    *,
    q: str | None,
    category: str | None,
    stage: str | None,
    remote: bool | None,
    min_hours: int | None,
    max_hours: int | None,
    has_open_roles: bool,
    cutoff: datetime | None,
) -> tuple[list[uuid.UUID], dict[uuid.UUID, float]] | None:
    """Use PostgreSQL GIN tsvector and btree indexes to pre-filter published project IDs."""
    if not _is_postgres(db):
        return None

    conditions: list[Any] = [
        Project.deleted_at.is_(None),
        Project.status.in_(PUBLISHED_VISIBILITIES),
    ]
    if has_open_roles:
        conditions.append(Project.status == "open")
        conditions.append(
            exists(
                select(ProjectRole.id).where(
                    ProjectRole.project_id == Project.id,
                    ProjectRole.is_open.is_(True),
                    ProjectRole.filled_count < ProjectRole.slots,
                )
            )
        )
    if category:
        conditions.append(Project.category == category.strip())
    if stage:
        conditions.append(Project.stage == stage.strip())
    if remote is not None:
        conditions.append(Project.is_remote.is_(remote))
    if min_hours is not None:
        conditions.append(Project.weekly_commitment_hours.is_not(None))
        conditions.append(Project.weekly_commitment_hours >= min_hours)
    if max_hours is not None:
        conditions.append(Project.weekly_commitment_hours.is_not(None))
        conditions.append(Project.weekly_commitment_hours <= max_hours)
    if cutoff is not None:
        conditions.append(func.coalesce(Project.published_at, Project.created_at) >= cutoff)

    rank_expr: Any = None
    if q and q.strip():
        q_clean = q.strip()
        tsq = func.websearch_to_tsquery("english", q_clean)
        phrases, tokens = _parse_search_terms(q_clean)
        like_patterns = [f"%{term}%" for term in [*phrases, *tokens]]
        text_matches: list[Any] = [Project.search_vector.op("@@")(tsq)]
        for pat in like_patterns:
            text_matches.append(Project.title.ilike(pat))
            text_matches.append(Project.summary.ilike(pat))
            text_matches.append(Project.description.ilike(pat))
            text_matches.append(
                exists(
                    select(ProjectRole.id).where(
                        ProjectRole.project_id == Project.id,
                        ProjectRole.title.ilike(pat),
                    )
                )
            )
        conditions.append(or_(*text_matches))
        rank_expr = func.ts_rank_cd(Project.search_vector, tsq)

    stmt = (
        select(Project.id, rank_expr.label("fts_rank"))
        if rank_expr is not None
        else select(Project.id)
    )
    rows = db.execute(stmt.where(and_(*conditions))).all()
    if rank_expr is not None:
        return [r[0] for r in rows], {r[0]: float(r[1] or 0.0) for r in rows}
    return [r[0] for r in rows], {}


class _DiscoveryContext:
    """Batch-loaded dataset supporting fast filtering, ranking, and card serialization."""

    def __init__(self, db: DbSession, *, viewer: User | None) -> None:
        self.viewer = viewer
        now = _utcnow()
        seven_days_ago = now - timedelta(days=7)
        today = now.date()

        if _is_postgres(db):
            self.projects = list(
                db.scalars(
                    select(Project).where(
                        Project.deleted_at.is_(None),
                        Project.status.in_(PUBLISHED_VISIBILITIES),
                    )
                ).all()
            )
            self.projects_by_id = {p.id: p for p in self.projects}
            project_ids = list(self.projects_by_id.keys())
            owner_ids = list({p.owner_id for p in self.projects})

            self.roles_by_project: dict[uuid.UUID, list[ProjectRole]] = {}
            role_ids: list[uuid.UUID] = []
            if project_ids:
                for role in db.scalars(
                    select(ProjectRole).where(ProjectRole.project_id.in_(project_ids))
                ).all():
                    self.roles_by_project.setdefault(role.project_id, []).append(role)
                    role_ids.append(role.id)

            self.skills_by_id = {s.id: s for s in db.scalars(select(Skill)).all()}
            self.role_skills_by_role: dict[uuid.UUID, list[RoleSkill]] = {}
            if role_ids:
                for rs in db.scalars(
                    select(RoleSkill).where(RoleSkill.role_id.in_(role_ids))
                ).all():
                    self.role_skills_by_role.setdefault(rs.role_id, []).append(rs)

            self.profiles_by_user = (
                {
                    p.user_id: p
                    for p in db.scalars(select(Profile).where(Profile.user_id.in_(owner_ids))).all()
                }
                if owner_ids
                else {}
            )
            self.active_users = (
                {
                    u.id
                    for u in db.scalars(
                        select(User).where(
                            User.id.in_(owner_ids),
                            User.is_active.is_(True),
                            User.deleted_at.is_(None),
                        )
                    ).all()
                }
                if owner_ids
                else set()
            )

            self.bookmark_counts: dict[uuid.UUID, int] = {}
            self.viewer_bookmarked_ids: set[uuid.UUID] = set()
            self.recent_bookmark_counts: dict[uuid.UUID, int] = {}
            self.recent_app_counts: dict[uuid.UUID, int] = {}
            self.next_milestone_by_project: dict[uuid.UUID, date] = {}

            if project_ids:
                for pid, total_count in db.execute(
                    select(Bookmark.project_id, func.count(Bookmark.id))
                    .where(Bookmark.project_id.in_(project_ids))
                    .group_by(Bookmark.project_id)
                ).all():
                    self.bookmark_counts[pid] = int(total_count)

                for pid, recent_count in db.execute(
                    select(Bookmark.project_id, func.count(Bookmark.id))
                    .where(
                        Bookmark.project_id.in_(project_ids),
                        Bookmark.created_at >= seven_days_ago,
                    )
                    .group_by(Bookmark.project_id)
                ).all():
                    self.recent_bookmark_counts[pid] = int(recent_count)

                if viewer is not None:
                    for pid in db.scalars(
                        select(Bookmark.project_id).where(
                            Bookmark.user_id == viewer.id,
                            Bookmark.project_id.in_(project_ids),
                        )
                    ).all():
                        self.viewer_bookmarked_ids.add(pid)

                for pid, app_count in db.execute(
                    select(Application.project_id, func.count(Application.id))
                    .where(
                        Application.project_id.in_(project_ids),
                        Application.created_at >= seven_days_ago,
                    )
                    .group_by(Application.project_id)
                ).all():
                    self.recent_app_counts[pid] = int(app_count)

                for pid, min_due in db.execute(
                    select(Milestone.project_id, func.min(Milestone.due_date))
                    .where(
                        Milestone.project_id.in_(project_ids),
                        Milestone.status != "done",
                        Milestone.due_date.is_not(None),
                        Milestone.due_date >= today,
                    )
                    .group_by(Milestone.project_id)
                ).all():
                    if min_due is not None:
                        self.next_milestone_by_project[pid] = min_due
        else:
            self.projects = [
                p
                for p in db.scalars(select(Project).where(Project.deleted_at.is_(None))).all()
                if p.status in PUBLISHED_VISIBILITIES
            ]
            self.projects_by_id = {p.id: p for p in self.projects}

            self.roles_by_project = {}
            for role in db.scalars(select(ProjectRole)).all():
                self.roles_by_project.setdefault(role.project_id, []).append(role)

            self.skills_by_id = {s.id: s for s in db.scalars(select(Skill)).all()}
            self.role_skills_by_role = {}
            for rs in db.scalars(select(RoleSkill)).all():
                self.role_skills_by_role.setdefault(rs.role_id, []).append(rs)

            self.profiles_by_user = {p.user_id: p for p in db.scalars(select(Profile)).all()}
            self.active_users = {
                u.id
                for u in db.scalars(
                    select(User).where(User.is_active.is_(True), User.deleted_at.is_(None))
                ).all()
            }

            self.bookmark_counts = {}
            self.viewer_bookmarked_ids = set()
            self.recent_bookmark_counts = {}
            for bm in db.scalars(select(Bookmark)).all():
                self.bookmark_counts[bm.project_id] = self.bookmark_counts.get(bm.project_id, 0) + 1
                if _ensure_utc(bm.created_at) >= seven_days_ago:
                    self.recent_bookmark_counts[bm.project_id] = (
                        self.recent_bookmark_counts.get(bm.project_id, 0) + 1
                    )
                if viewer and bm.user_id == viewer.id:
                    self.viewer_bookmarked_ids.add(bm.project_id)

            self.recent_app_counts = {}
            for app in db.scalars(select(Application)).all():
                if _ensure_utc(app.created_at) >= seven_days_ago:
                    self.recent_app_counts[app.project_id] = (
                        self.recent_app_counts.get(app.project_id, 0) + 1
                    )

            self.next_milestone_by_project = {}
            for ms in db.scalars(select(Milestone)).all():
                if ms.status != "done" and ms.due_date is not None and ms.due_date >= today:
                    prev = self.next_milestone_by_project.get(ms.project_id)
                    if prev is None or ms.due_date < prev:
                        self.next_milestone_by_project[ms.project_id] = ms.due_date

        self.viewer_skill_ids: set[uuid.UUID] = set()
        if viewer is not None:
            for us in db.scalars(select(UserSkill).where(UserSkill.user_id == viewer.id)).all():
                self.viewer_skill_ids.add(us.skill_id)

    def project_skill_ids(
        self,
        project_id: uuid.UUID,
        *,
        open_only: bool = False,
        required_only: bool = False,
    ) -> set[uuid.UUID]:
        ids: set[uuid.UUID] = set()
        for role in self.roles_by_project.get(project_id, []):
            if open_only and not (role.is_open and role.filled_count < role.slots):
                continue
            for rs in self.role_skills_by_role.get(role.id, []):
                if required_only and rs.importance != "required":
                    continue
                if rs.skill_id in self.skills_by_id:
                    ids.add(rs.skill_id)
        return ids

    def ordered_skill_names(self, project_id: uuid.UUID) -> list[str]:
        score_by_name: dict[str, tuple[int, str]] = {}
        for role in self.roles_by_project.get(project_id, []):
            role_bonus = 2 if (role.is_open and role.filled_count < role.slots) else 0
            for rs in self.role_skills_by_role.get(role.id, []):
                skill = self.skills_by_id.get(rs.skill_id)
                if skill is None:
                    continue
                priority = role_bonus + (1 if rs.importance == "required" else 0)
                existing = score_by_name.get(skill.name)
                if existing is None or priority > existing[0]:
                    score_by_name[skill.name] = (priority, skill.name.lower())
        ordered = sorted(score_by_name.items(), key=lambda kv: (-kv[1][0], kv[1][1]))
        return [name for name, _meta in ordered]

    def match_count_for_viewer(self, project_id: uuid.UUID) -> int | None:
        if self.viewer is None:
            return None
        if not self.viewer_skill_ids:
            return 0
        proj_skills = self.project_skill_ids(project_id, open_only=False)
        return len(proj_skills & self.viewer_skill_ids)

    def to_search_card(self, project: Project) -> ProjectSearchCard:
        roles = self.roles_by_project.get(project.id, [])
        open_roles_count = (
            sum(1 for r in roles if r.is_open and r.filled_count < r.slots)
            if project.status == "open"
            else 0
        )
        prof = self.profiles_by_user.get(project.owner_id)
        owner = ProjectOwnerCard(
            user_id=project.owner_id,
            username=prof.username if prof else f"user_{project.owner_id.hex[:8]}",
            full_name=prof.full_name if prof else "Creator",
            headline=prof.headline if prof else None,
            avatar_url=prof.avatar_url if prof else None,
        )
        return ProjectSearchCard(
            id=project.id,
            slug=project.slug,
            title=project.title,
            summary=project.summary,
            category=project.category,
            stage=project.stage,
            status=project.status,
            cover_image_url=project.cover_image_url,
            is_remote=project.is_remote,
            location=project.location,
            weekly_commitment_hours=project.weekly_commitment_hours,
            skills=self.ordered_skill_names(project.id),
            open_roles_count=open_roles_count,
            total_roles_count=len(roles),
            owner=owner,
            published_at=project.published_at,
            created_at=project.created_at,
            is_bookmarked=(project.id in self.viewer_bookmarked_ids),
            matched_skills_count=self.match_count_for_viewer(project.id),
        )


def _compute_text_relevance(
    project: Project,
    roles: list[ProjectRole],
    phrases: list[str],
    tokens: list[str],
    fts_rank: float,
) -> float | None:
    if not phrases and not tokens:
        return 0.0

    title_l = project.title.lower()
    summary_l = project.summary.lower()
    desc_l = project.description.lower()
    tags_l = " ".join(t.lower() for t in (project.tags or []))
    roles_l = " ".join(r.title.lower() for r in roles)
    combined = " ".join((title_l, summary_l, desc_l, tags_l, roles_l))

    score = fts_rank * 4.0
    for phrase in phrases:
        if phrase not in combined:
            return None
        if phrase in title_l:
            score += 6.0
        elif phrase in summary_l:
            score += 4.0
        elif phrase in roles_l or phrase in tags_l:
            score += 3.5
        else:
            score += 2.0

    for tok in tokens:
        if tok not in combined:
            return None
        if tok in title_l:
            score += 5.0
        if tok in roles_l or tok in tags_l:
            score += 3.0
        if tok in summary_l:
            score += 2.0
        if tok in desc_l:
            score += 1.0

    return score


def search_projects(
    db: DbSession,
    *,
    viewer: User | None = None,
    q: str | None = None,
    skills: list[str] | None = None,
    skill_mode: SkillMatchMode = "any",
    category: str | None = None,
    stage: str | None = None,
    experience_level: str | None = None,
    remote: bool | None = None,
    min_hours: int | None = None,
    max_hours: int | None = None,
    has_open_roles: bool = True,
    posted_within: PostedWithinWindow | None = None,
    sort: ProjectSort | None = None,
    page: int = 1,
    page_size: int = 18,
    background_tasks: BackgroundTasks | None = None,
) -> ProjectSearchResponse:
    """Search, filter, sort, and paginate published projects without AI."""
    cutoff = _posted_cutoff(posted_within)
    skill_filter_ids = _resolve_skill_filter_ids(db, skills)
    phrases, tokens = _parse_search_terms(q)
    has_query = bool(phrases or tokens)

    resolved_sort: ProjectSort
    if sort is not None:
        resolved_sort = "newest" if (sort == "relevant" and not has_query) else sort
    else:
        resolved_sort = "relevant" if has_query else "newest"

    pg_pre = _pg_filter_project_ids(
        db,
        q=q,
        category=category,
        stage=stage,
        remote=remote,
        min_hours=min_hours,
        max_hours=max_hours,
        has_open_roles=has_open_roles,
        cutoff=cutoff,
    )

    ctx = _DiscoveryContext(db, viewer=viewer)
    candidate_projects = (
        [ctx.projects_by_id[pid] for pid in pg_pre[0] if pid in ctx.projects_by_id]
        if pg_pre is not None
        else list(ctx.projects)
    )
    fts_ranks = pg_pre[1] if pg_pre is not None else {}

    cat_clean = category.strip() if category and category.strip() else None
    stage_clean = stage.strip().lower() if stage and stage.strip() else None
    exp_clean = (
        experience_level.strip().lower() if experience_level and experience_level.strip() else None
    )

    scored: list[tuple[Project, float]] = []
    for proj in candidate_projects:
        if proj.owner_id not in ctx.active_users:
            continue
        roles = ctx.roles_by_project.get(proj.id, [])
        open_roles = [r for r in roles if r.is_open and r.filled_count < r.slots]

        if has_open_roles and (proj.status != "open" or not open_roles):
            continue
        if cat_clean and proj.category != cat_clean:
            continue
        if stage_clean and proj.stage.lower() != stage_clean:
            continue
        if remote is not None and proj.is_remote is not remote:
            continue
        if min_hours is not None and (
            proj.weekly_commitment_hours is None or proj.weekly_commitment_hours < min_hours
        ):
            continue
        if max_hours is not None and (
            proj.weekly_commitment_hours is None or proj.weekly_commitment_hours > max_hours
        ):
            continue
        if cutoff is not None:
            posted_ts = _ensure_utc(proj.published_at or proj.created_at)
            if posted_ts < cutoff:
                continue

        if exp_clean:
            exp_pool = open_roles if has_open_roles else roles
            if not any(r.experience_level.lower() == exp_clean for r in exp_pool):
                continue

        if skill_filter_ids:
            proj_skill_set = ctx.project_skill_ids(proj.id, open_only=False)
            if skill_mode == "all":
                if not all(sid in proj_skill_set for sid in skill_filter_ids):
                    continue
            elif not any(sid in proj_skill_set for sid in skill_filter_ids):
                continue

        relevance = _compute_text_relevance(
            proj,
            roles,
            phrases,
            tokens,
            fts_ranks.get(proj.id, 0.0),
        )
        if relevance is None:
            continue

        scored.append((proj, relevance))

    if resolved_sort == "relevant" and has_query:
        scored.sort(
            key=lambda item: (
                -item[1],
                -_ensure_utc(item[0].published_at or item[0].created_at).timestamp(),
                str(item[0].id),
            )
        )
    elif resolved_sort == "most_bookmarked":
        scored.sort(
            key=lambda item: (
                -ctx.bookmark_counts.get(item[0].id, 0),
                -_ensure_utc(item[0].published_at or item[0].created_at).timestamp(),
                str(item[0].id),
            )
        )
    elif resolved_sort == "best_match":
        scored.sort(
            key=lambda item: (
                -(ctx.match_count_for_viewer(item[0].id) or 0),
                -len(ctx.project_skill_ids(item[0].id, required_only=True) & ctx.viewer_skill_ids),
                -_ensure_utc(item[0].published_at or item[0].created_at).timestamp(),
                str(item[0].id),
            )
        )
    elif resolved_sort == "closing_soon":

        def _closing_key(item: tuple[Project, float]) -> tuple[int, float, float, str]:
            proj = item[0]
            due = ctx.next_milestone_by_project.get(proj.id)
            if due is not None:
                return (
                    0,
                    float(due.toordinal()),
                    -_ensure_utc(proj.published_at or proj.created_at).timestamp(),
                    str(proj.id),
                )
            remaining = sum(
                max(0, r.slots - r.filled_count)
                for r in ctx.roles_by_project.get(proj.id, [])
                if r.is_open
            )
            return (
                1 if remaining > 0 else 2,
                float(remaining if remaining > 0 else 9999),
                -_ensure_utc(proj.published_at or proj.created_at).timestamp(),
                str(proj.id),
            )

        scored.sort(key=_closing_key)
    else:
        scored.sort(
            key=lambda item: (
                -_ensure_utc(item[0].published_at or item[0].created_at).timestamp(),
                str(item[0].id),
            )
        )

    total = len(scored)
    offset = (page - 1) * page_size
    page_items = [ctx.to_search_card(proj) for proj, _score in scored[offset : offset + page_size]]

    enqueue_interaction_event(
        user_id=viewer.id if viewer else None,
        event_type="search",
        target_type="project",
        target_id=None,
        metadata={
            "q": q.strip() if q and q.strip() else None,
            "filters": {
                "skills": skills or [],
                "skill_mode": skill_mode,
                "category": cat_clean,
                "stage": stage_clean,
                "experience_level": exp_clean,
                "remote": remote,
                "min_hours": min_hours,
                "max_hours": max_hours,
                "has_open_roles": has_open_roles,
                "posted_within": posted_within,
            },
            "sort": resolved_sort,
            "page": page,
            "result_count": total,
        },
        background_tasks=background_tasks,
        db=db,
    )

    return ProjectSearchResponse(
        items=page_items,
        total=total,
        page=page,
        page_size=page_size,
        applied_sort=resolved_sort,
    )


def get_discovery_facets(db: DbSession) -> ProjectFacetsResponse:
    """Compute filter counts across currently published active projects."""
    ctx = _DiscoveryContext(db, viewer=None)
    cat_counts: dict[str, int] = {}
    stage_counts: dict[str, int] = {}
    exp_counts: dict[str, int] = {}
    remote_count = 0
    onsite_count = 0

    for proj in ctx.projects:
        if proj.owner_id not in ctx.active_users:
            continue
        cat_counts[proj.category] = cat_counts.get(proj.category, 0) + 1
        stage_counts[proj.stage] = stage_counts.get(proj.stage, 0) + 1
        if proj.is_remote:
            remote_count += 1
        else:
            onsite_count += 1
        seen_levels = {r.experience_level for r in ctx.roles_by_project.get(proj.id, [])}
        for lvl in seen_levels:
            exp_counts[lvl] = exp_counts.get(lvl, 0) + 1

    return ProjectFacetsResponse(
        categories=[
            FacetBucket(value=k, count=v)
            for k, v in sorted(cat_counts.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        stages=[
            FacetBucket(value=k, count=v)
            for k, v in sorted(stage_counts.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        experience_levels=[
            FacetBucket(value=k, count=v)
            for k, v in sorted(exp_counts.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        remote_count=remote_count,
        onsite_count=onsite_count,
    )


def _require_bookmarkable_project(db: DbSession, *, project_id: uuid.UUID, viewer: User) -> Project:
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")
    if project.status == "draft" and project.owner_id != viewer.id:
        raise AppError(status_code=404, code="not_found", message="Project not found.")
    if project.status == "archived" and project.owner_id != viewer.id:
        is_member = (
            db.scalar(
                select(Membership.id).where(
                    Membership.project_id == project.id,
                    Membership.user_id == viewer.id,
                    Membership.left_at.is_(None),
                )
            )
            is not None
        )
        if not is_member:
            raise AppError(status_code=404, code="not_found", message="Project not found.")
    return project


def add_bookmark(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    user: User,
    background_tasks: BackgroundTasks | None = None,
) -> BookmarkToggleResponse:
    """Save a project bookmark idempotently and queue background telemetry."""
    project = _require_bookmarkable_project(db, project_id=project_id, viewer=user)
    existing = db.scalar(
        select(Bookmark).where(
            Bookmark.user_id == user.id,
            Bookmark.project_id == project.id,
        )
    )
    if existing is None:
        db.add(
            Bookmark(
                id=uuid.uuid4(),
                user_id=user.id,
                project_id=project.id,
            )
        )
        db.commit()
        enqueue_interaction_event(
            user_id=user.id,
            event_type="bookmark",
            target_type="project",
            target_id=project.id,
            metadata={"action": "add"},
            background_tasks=background_tasks,
            db=db,
        )
    return BookmarkToggleResponse(project_id=project.id, is_bookmarked=True)


def remove_bookmark(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    user: User,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    """Remove a saved bookmark idempotently and queue removal telemetry."""
    existing = db.scalar(
        select(Bookmark).where(
            Bookmark.user_id == user.id,
            Bookmark.project_id == project_id,
        )
    )
    if existing is not None:
        db.execute(
            delete(Bookmark).where(
                Bookmark.user_id == user.id,
                Bookmark.project_id == project_id,
            )
        )
        db.commit()
        enqueue_interaction_event(
            user_id=user.id,
            event_type="bookmark",
            target_type="project",
            target_id=project_id,
            metadata={"action": "remove"},
            background_tasks=background_tasks,
            db=db,
        )


def list_bookmarks(
    db: DbSession,
    *,
    user: User,
    page: int = 1,
    page_size: int = 18,
) -> BookmarkedProjectsResponse:
    """List current user's bookmarked projects ordered newest saved first."""
    bookmarks = db.scalars(
        select(Bookmark).where(Bookmark.user_id == user.id).order_by(Bookmark.created_at.desc())
    ).all()
    ctx = _DiscoveryContext(db, viewer=user)
    ordered_projects = [
        ctx.projects_by_id[bm.project_id] for bm in bookmarks if bm.project_id in ctx.projects_by_id
    ]
    total = len(ordered_projects)
    offset = (page - 1) * page_size
    return BookmarkedProjectsResponse(
        items=[ctx.to_search_card(p) for p in ordered_projects[offset : offset + page_size]],
        total=total,
        page=page,
        page_size=page_size,
    )


def _rank_trending_projects(ctx: _DiscoveryContext, *, limit: int = 6) -> list[ProjectSearchCard]:
    open_projects = [
        p for p in ctx.projects if p.status == "open" and p.owner_id in ctx.active_users
    ]
    open_projects.sort(
        key=lambda p: (
            -(ctx.recent_app_counts.get(p.id, 0) + ctx.recent_bookmark_counts.get(p.id, 0)),
            -(ctx.recent_app_counts.get(p.id, 0)),
            -_ensure_utc(p.published_at or p.created_at).timestamp(),
            str(p.id),
        )
    )
    return [ctx.to_search_card(p) for p in open_projects[:limit]]


def list_trending_projects(
    db: DbSession,
    *,
    viewer: User | None = None,
    limit: int = 6,
) -> list[ProjectSearchCard]:
    """Return open projects ranked by 7-day applications and bookmark momentum."""
    ctx = _DiscoveryContext(db, viewer=viewer)
    return _rank_trending_projects(ctx, limit=limit)


def dismiss_suggested_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    user: User,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    """Persist rule-based suggestion dismissal so project stays excluded on Dashboard."""
    _require_bookmarkable_project(db, project_id=project_id, viewer=user)
    existing = db.scalars(
        select(InteractionEvent).where(
            InteractionEvent.user_id == user.id,
            InteractionEvent.event_type == "suggestion_dismiss",
            InteractionEvent.target_id == project_id,
        )
    ).all()
    if not existing:
        enqueue_interaction_event(
            user_id=user.id,
            event_type="suggestion_dismiss",
            target_type="project",
            target_id=project_id,
            metadata={"source": "dashboard"},
            background_tasks=background_tasks,
            db=db,
        )


def record_suggestion_click(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    source: str,
    user: User,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    """Record silent interaction event when user opens a suggested/discovery project card."""
    enqueue_interaction_event(
        user_id=user.id,
        event_type="suggestion_click",
        target_type="project",
        target_id=project_id,
        metadata={"source": source},
        background_tasks=background_tasks,
        db=db,
    )


def get_dashboard_summary(db: DbSession, *, user: User) -> DashboardSummaryResponse:
    """Build rule-based logged-in Dashboard sections with zero AI."""
    from app.services.profile import build_my_profile_response

    my_profile = build_my_profile_response(db, user=user)
    ctx = _DiscoveryContext(db, viewer=user)
    today = _utcnow().date()
    due_horizon = today + timedelta(days=7)

    all_non_deleted = db.scalars(
        select(Project).where(Project.deleted_at.is_(None)).order_by(Project.updated_at.desc())
    ).all()
    projects_by_any_id = {p.id: p for p in all_non_deleted}

    # 1. Drafts owned by user
    drafts: list[ProjectBriefCard] = []
    for proj in all_non_deleted:
        if proj.owner_id == user.id and proj.status == "draft":
            roles = ctx.roles_by_project.get(proj.id, [])
            drafts.append(
                ProjectBriefCard(
                    id=proj.id,
                    title=proj.title,
                    slug=proj.slug,
                    summary=proj.summary,
                    category=proj.category,
                    stage=proj.stage,
                    status=proj.status,
                    cover_image_url=proj.cover_image_url,
                    open_roles_count=sum(
                        1 for r in roles if r.is_open and r.filled_count < r.slots
                    ),
                    total_roles_count=len(roles),
                    weekly_commitment_hours=proj.weekly_commitment_hours,
                    is_remote=proj.is_remote,
                    created_at=proj.created_at,
                    published_at=proj.published_at,
                )
            )

    # 2. Memberships & tasks due within 7 days
    user_memberships = db.scalars(
        select(Membership).where(Membership.user_id == user.id, Membership.left_at.is_(None))
    ).all()
    member_project_ids = {m.project_id for m in user_memberships}

    tasks = db.scalars(select(Task)).all()
    tasks_due: list[ContinueTaskItem] = []
    for task in tasks:
        if task.project_id not in member_project_ids:
            continue
        if task.status == "done" or task.due_date is None:
            continue
        if task.due_date <= due_horizon:
            task_proj = projects_by_any_id.get(task.project_id)
            if task_proj is None or task_proj.status not in {"open", "in_progress"}:
                continue
            tasks_due.append(
                ContinueTaskItem(
                    id=task.id,
                    project_id=task_proj.id,
                    project_title=task_proj.title,
                    project_slug=task_proj.slug,
                    title=task.title,
                    status=task.status,
                    priority=task.priority,
                    due_date=task.due_date,
                )
            )
    tasks_due.sort(key=lambda item: (item.due_date or due_horizon, item.title.lower()))

    # 3. User's pending applications + applied project set
    all_apps = db.scalars(select(Application)).all()
    all_roles_by_id: dict[uuid.UUID, ProjectRole] = {
        r.id: r for roles in ctx.roles_by_project.values() for r in roles
    }
    pending_applications: list[ContinueApplicationItem] = []
    excluded_applied_projects: set[uuid.UUID] = set()
    pending_owner_counts: dict[uuid.UUID, int] = {}

    for app in all_apps:
        app_proj = projects_by_any_id.get(app.project_id)
        if app.applicant_id == user.id:
            if app.status != "withdrawn":
                excluded_applied_projects.add(app.project_id)
            if app.status == "pending" and app_proj is not None:
                role = all_roles_by_id.get(app.role_id)
                pending_applications.append(
                    ContinueApplicationItem(
                        id=app.id,
                        project_id=app_proj.id,
                        project_title=app_proj.title,
                        project_slug=app_proj.slug,
                        role_title=role.title if role else "Collaborator role",
                        status=app.status,
                        created_at=app.created_at,
                    )
                )
        if (
            app.status == "pending"
            and app_proj is not None
            and app_proj.owner_id == user.id
            and app_proj.status in {"open", "in_progress"}
        ):
            pending_owner_counts[app_proj.id] = pending_owner_counts.get(app_proj.id, 0) + 1

    pending_applications.sort(key=lambda item: _ensure_utc(item.created_at), reverse=True)

    # 4. Pending actions for owner
    owner_pending_actions: list[OwnerPendingActionItem] = []
    for pid, count in pending_owner_counts.items():
        pending_proj = projects_by_any_id.get(pid)
        if pending_proj is not None:
            owner_pending_actions.append(
                OwnerPendingActionItem(
                    project_id=pending_proj.id,
                    project_title=pending_proj.title,
                    project_slug=pending_proj.slug,
                    pending_count=count,
                )
            )
    owner_pending_actions.sort(key=lambda item: (-item.pending_count, item.project_title.lower()))

    # 5. Dismissed project IDs
    dismissed_ids = {
        ev.target_id
        for ev in db.scalars(
            select(InteractionEvent).where(
                InteractionEvent.user_id == user.id,
                InteractionEvent.event_type == "suggestion_dismiss",
            )
        ).all()
        if ev.target_id is not None
    }

    # 6. Rule-based Suggested Projects:
    # Open projects with unfilled roles overlapping required skills (excl. own/applied/saved).
    suggested_scored: list[tuple[Project, int, int]] = []
    for proj in ctx.projects:
        if proj.status != "open" or proj.owner_id not in ctx.active_users:
            continue
        if proj.owner_id == user.id or proj.id in member_project_ids:
            continue
        if proj.id in excluded_applied_projects or proj.id in ctx.viewer_bookmarked_ids:
            continue
        if proj.id in dismissed_ids:
            continue
        open_roles = [
            r
            for r in ctx.roles_by_project.get(proj.id, [])
            if r.is_open and r.filled_count < r.slots
        ]
        if not open_roles:
            continue

        req_ids = ctx.project_skill_ids(proj.id, open_only=True, required_only=True)
        any_ids = ctx.project_skill_ids(proj.id, open_only=True, required_only=False)
        req_overlap = len(req_ids & ctx.viewer_skill_ids) if ctx.viewer_skill_ids else 0
        total_overlap = len(any_ids & ctx.viewer_skill_ids) if ctx.viewer_skill_ids else 0
        if ctx.viewer_skill_ids and total_overlap == 0:
            continue
        suggested_scored.append((proj, req_overlap, total_overlap))

    suggested_scored.sort(
        key=lambda item: (
            -item[1],
            -item[2],
            -_ensure_utc(item[0].published_at or item[0].created_at).timestamp(),
            str(item[0].id),
        )
    )
    suggested_projects = [ctx.to_search_card(p) for p, _req, _tot in suggested_scored[:6]]

    # 7. Trending (7d) & Recently Posted
    trending_projects = _rank_trending_projects(ctx, limit=4)
    recent_open = [p for p in ctx.projects if p.status == "open" and p.owner_id in ctx.active_users]
    recent_open.sort(
        key=lambda p: (
            -_ensure_utc(p.published_at or p.created_at).timestamp(),
            str(p.id),
        )
    )
    recently_posted = [ctx.to_search_card(p) for p in recent_open[:4]]

    return DashboardSummaryResponse(
        full_name=my_profile.full_name,
        username=my_profile.username,
        profile_completeness=my_profile.profile_completeness,
        completeness_next_steps=my_profile.completeness_next_steps,
        continue_items=DashboardContinueSection(
            drafts=drafts[:4],
            tasks_due=tasks_due[:5],
            pending_applications=pending_applications[:5],
        ),
        suggested_projects=suggested_projects,
        trending_projects=trending_projects,
        recently_posted=recently_posted,
        owner_pending_actions=owner_pending_actions,
    )
