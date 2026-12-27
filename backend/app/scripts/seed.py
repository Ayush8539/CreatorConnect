"""Deterministic realistic seed and reset script for CreatorConnect Phase 3+.

Note: Seeded accounts use ``DEV_PLACEHOLDER_PASSWORD_HASH`` (an Argon2id PHC
placeholder string) for local development data consistency. Real password
hashing and credential verification are wired in Phase 4.
"""

from __future__ import annotations

import argparse
import random
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Final

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.database import Base, get_session_factory
from app.models import (
    ActivityEvent,
    Application,
    Bookmark,
    Discussion,
    DiscussionComment,
    Invitation,
    Membership,
    Milestone,
    Notification,
    NotificationPreference,
    PortfolioItem,
    Profile,
    Project,
    ProjectRole,
    Review,
    RoleSkill,
    Skill,
    SkillAlias,
    Task,
    TaskComment,
    User,
    UserSkill,
)

DEV_PLACEHOLDER_PASSWORD_HASH: Final[str] = (
    "$argon2id$v=19$m=65536,t=3,p=4$Y3JlYXRvcmNvbm5lY3RkZXY$placeholderhashforphase3seedonly"
)

DEFAULT_REFERENCE_TIME: Final[datetime] = datetime(2026, 3, 15, 12, 0, tzinfo=UTC)

SKILL_CATALOG: Final[tuple[tuple[str, str, str], ...]] = (
    # frontend (8)
    ("React", "react", "frontend"),
    ("TypeScript", "typescript", "frontend"),
    ("Next.js", "nextjs", "frontend"),
    ("Vue.js", "vuejs", "frontend"),
    ("Svelte", "svelte", "frontend"),
    ("Tailwind CSS", "tailwind-css", "frontend"),
    ("HTML & CSS", "html-css", "frontend"),
    ("GraphQL Client", "graphql-client", "frontend"),
    # backend (8)
    ("Python", "python", "backend"),
    ("FastAPI", "fastapi", "backend"),
    ("Django", "django", "backend"),
    ("Node.js", "nodejs", "backend"),
    ("Go", "go", "backend"),
    ("PostgreSQL", "postgresql", "backend"),
    ("Redis", "redis", "backend"),
    ("GraphQL API", "graphql-api", "backend"),
    # mobile (6)
    ("React Native", "react-native", "mobile"),
    ("Flutter", "flutter", "mobile"),
    ("Swift", "swift", "mobile"),
    ("Kotlin", "kotlin", "mobile"),
    ("iOS UIKit", "ios-uikit", "mobile"),
    ("Jetpack Compose", "jetpack-compose", "mobile"),
    # data (7)
    ("Pandas", "pandas", "data"),
    ("SQL Analytics", "sql-analytics", "data"),
    ("PyTorch", "pytorch", "data"),
    ("Scikit-learn", "scikit-learn", "data"),
    ("Data Visualization", "data-visualization", "data"),
    ("Apache Spark", "apache-spark", "data"),
    ("LLM Engineering", "llm-engineering", "data"),
    # design (8)
    ("Figma", "figma", "design"),
    ("UI Design", "ui-design", "design"),
    ("UX Research", "ux-research", "design"),
    ("Design Systems", "design-systems", "design"),
    ("Interaction Design", "interaction-design", "design"),
    ("Motion Design", "motion-design", "design"),
    ("Prototyping", "prototyping", "design"),
    ("Brand Identity", "brand-identity", "design"),
    # devops (6)
    ("Docker", "docker", "devops"),
    ("Kubernetes", "kubernetes", "devops"),
    ("GitHub Actions", "github-actions", "devops"),
    ("Terraform", "terraform", "devops"),
    ("AWS", "aws", "devops"),
    ("Linux Administration", "linux-administration", "devops"),
    # game (5)
    ("Unity", "unity", "game"),
    ("Unreal Engine", "unreal-engine", "game"),
    ("Godot", "godot", "game"),
    ("C# Gameplay", "csharp-gameplay", "game"),
    ("3D Modeling", "3d-modeling", "game"),
    # product (6)
    ("Product Management", "product-management", "product"),
    ("User Interviews", "user-interviews", "product"),
    ("Agile Roadmapping", "agile-roadmapping", "product"),
    ("Technical Writing", "technical-writing", "product"),
    ("QA Testing", "qa-testing", "product"),
    ("Growth Analytics", "growth-analytics", "product"),
    # other (6)
    ("Video Editing", "video-editing", "other"),
    ("Audio Production", "audio-production", "other"),
    ("Community Building", "community-building", "other"),
    ("Developer Advocacy", "developer-advocacy", "other"),
    ("Cybersecurity", "cybersecurity", "other"),
    ("Accessibility (a11y)", "accessibility-a11y", "other"),
)

SKILL_ALIASES_MAP: Final[tuple[tuple[str, str], ...]] = (
    ("react", "reactjs"),
    ("typescript", "ts"),
    ("nextjs", "next"),
    ("vuejs", "vue"),
    ("tailwind-css", "tailwind"),
    ("python", "py"),
    ("nodejs", "node"),
    ("go", "golang"),
    ("postgresql", "postgres"),
    ("react-native", "rn"),
    ("scikit-learn", "sklearn"),
    ("data-visualization", "dataviz"),
    ("ui-design", "ui"),
    ("ux-research", "ux"),
    ("kubernetes", "k8s"),
    ("github-actions", "gh-actions"),
    ("csharp-gameplay", "c#"),
    ("product-management", "pm"),
    ("accessibility-a11y", "a11y"),
    ("linux-administration", "linux"),
)

FIRST_NAMES: Final[tuple[str, ...]] = (
    "Aarav",
    "Aditi",
    "Alex",
    "Amara",
    "Ananya",
    "Andre",
    "Aria",
    "Arjun",
    "Camila",
    "Chloe",
    "Daniel",
    "Dev",
    "Elena",
    "Ethan",
    "Fatima",
    "Gabriel",
    "Hannah",
    "Harsh",
    "Ibrahim",
    "Ishaan",
    "Jasmine",
    "Jordan",
    "Kabir",
    "Klara",
    "Liam",
    "Lucas",
    "Maya",
    "Meera",
    "Mateo",
    "Nadia",
    "Noah",
    "Nikhil",
    "Olivia",
    "Omar",
    "Priya",
    "Rohan",
    "Ryan",
    "Sana",
    "Sofia",
    "Tariq",
    "Vikram",
    "Yuki",
    "Zain",
    "Zara",
)

LAST_NAMES: Final[tuple[str, ...]] = (
    "Agarwal",
    "Alvarez",
    "Bansal",
    "Brooks",
    "Chen",
    "Das",
    "Desai",
    "Evans",
    "Fernandez",
    "Foster",
    "Gupta",
    "Hassan",
    "Hayes",
    "Iyer",
    "Joshi",
    "Kapoor",
    "Khan",
    "Kim",
    "Kulkarni",
    "Lin",
    "Malhotra",
    "Mehta",
    "Morales",
    "Nair",
    "Nguyen",
    "Okafor",
    "Patel",
    "Pereira",
    "Rao",
    "Reddy",
    "Rivera",
    "Rossi",
    "Sato",
    "Sen",
    "Sharma",
    "Silva",
    "Singh",
    "Tanaka",
    "Varma",
    "verma",
    "Walker",
    "Wang",
    "Williams",
    "Zhang",
)

LOCATIONS: Final[tuple[str, ...]] = (
    "Bengaluru, IN",
    "San Francisco, US",
    "London, UK",
    "Toronto, CA",
    "Berlin, DE",
    "Austin, US",
    "Singapore, SG",
    "Mumbai, IN",
    "New York, US",
    "Seattle, US",
    "Hyderabad, IN",
    "Pune, IN",
    "Remote (IST)",
    "Remote (UTC)",
    "Remote (EST)",
)

INTEREST_TAGS: Final[tuple[str, ...]] = (
    "open-source",
    "developer-tools",
    "edtech",
    "civic-tech",
    "climate-tech",
    "design-systems",
    "ai-workflows",
    "indie-games",
    "campus-apps",
    "accessibility",
    "fintech-lite",
    "creator-tools",
    "productivity",
)

HEADLINES_BY_LEVEL: Final[dict[str, tuple[str, ...]]] = {
    "beginner": (
        "CS undergrad exploring full-stack side projects",
        "Design student building accessible web interfaces",
        "Junior Python developer eager to ship real products",
        "Aspiring mobile builder learning cross-platform apps",
    ),
    "intermediate": (
        "Full-stack engineer focused on clean APIs and React UIs",
        "Product designer focused on accessible product workflows",
        "Data engineer building analytical pipelines and dashboards",
        "Mobile & backend collaborator open for weekend sprints",
    ),
    "advanced": (
        "Staff-level architect mentoring early product teams",
        "Design systems lead specializing in React & Figma tokens",
        "Distributed systems & DevOps mentor for open-source teams",
        "Applied ML engineer shipping pragmatic user-facing features",
    ),
}

PROJECT_ARCHETYPES: Final[tuple[tuple[str, str, str, tuple[str, ...]], ...]] = (
    (
        "Campus Pantry",
        "Civic & Campus",
        "Surplus campus meal alert board connecting dining halls with student volunteers.",
        ("civic-tech", "campus", "notifications", "sustainability"),
    ),
    (
        "PatchNote Studio",
        "Developer Tools",
        "Release-note editor that turns merged pull requests into clear changelogs.",
        ("dev-tools", "markdown", "github", "changelog"),
    ),
    (
        "StudySprint",
        "EdTech",
        "Focused cohort study timer and peer accountability room for exam prep.",
        ("edtech", "productivity", "cohorts", "web-app"),
    ),
    (
        "TransitPulse",
        "Civic & Campus",
        "Crowdsourced local bus arrival predictor for mid-sized college towns.",
        ("transit", "maps", "mobile", "open-data"),
    ),
    (
        "GridCraft UI",
        "Design & Creative",
        "Open-source wireframe kit and token inspector built for fast React prototyping.",
        ("design-systems", "figma", "tokens", "accessibility"),
    ),
    (
        "QueryLens",
        "AI & Data",
        "Visual PostgreSQL query plan explainer highlighting slow joins and missing indexes.",
        ("postgresql", "performance", "visualization", "dev-tools"),
    ),
    (
        "SoundBoard Lab",
        "Games",
        "Browser-based foley mixer and loop exporter for indie game jams.",
        ("audio", "game-dev", "web-audio", "creative"),
    ),
    (
        "HabitGarden",
        "Mobile",
        "Offline-first weekly habit tracker designed without streak guilt or dark patterns.",
        ("mobile", "wellness", "offline-first", "design"),
    ),
    (
        "MentorLoop",
        "EdTech",
        "Portfolio review queue connecting junior developers with alumni reviewers.",
        ("mentorship", "portfolios", "reviews", "community"),
    ),
    (
        "CarbonLedger",
        "AI & Data",
        "Small-team cloud compute emissions estimator synced with CI build minutes.",
        ("climate-tech", "ci-cd", "analytics", "sustainability"),
    ),
)

ROLE_TEMPLATES: Final[tuple[tuple[str, str, tuple[str, ...]], ...]] = (
    (
        "Frontend Engineer",
        "Own responsive UI views, accessible forms, and state management with clean TypeScript.",
        ("react", "typescript", "tailwind-css"),
    ),
    (
        "Backend Engineer",
        "Build REST endpoints, PostgreSQL queries, validation schemas, and integration tests.",
        ("python", "fastapi", "postgresql"),
    ),
    (
        "Product Designer",
        "Design user flows, component states, copy, and high-contrast Figma prototypes.",
        ("figma", "ui-design", "ux-research"),
    ),
    (
        "Mobile Collaborator",
        "Implement offline-capable mobile views and crisp gesture interactions.",
        ("react-native", "typescript", "prototyping"),
    ),
    (
        "Data & ML Contributor",
        "Analyze user signals, build evaluation notebooks, and surface clear charts.",
        ("python", "pandas", "sql-analytics"),
    ),
    (
        "DevOps & QA Lead",
        "Maintain CI pipelines, Docker environments, and end-to-end release checks.",
        ("docker", "github-actions", "qa-testing"),
    ),
    (
        "Product & Docs Lead",
        "Coordinate milestones, run weekly user interviews, and keep docs crisp.",
        ("product-management", "user-interviews", "technical-writing"),
    ),
)

PORTFOLIO_TITLES: Final[tuple[str, ...]] = (
    "Accessible Design Token Kit",
    "PostgreSQL Query Analyzer CLI",
    "Campus Event Discovery PWA",
    "Real-Time Markdown Notes Workspace",
    "System Telemetry Dashboard",
    "Indie Game Dialogue Tree Editor",
    "Open Civic Transit Map",
    "Automated CI Cost Reporter",
)

REVIEW_COMMENTS: Final[tuple[str, ...]] = (
    "Reliable communicator who shipped every milestone PR ahead of schedule.",
    "Brought clarity to tricky API edge cases and reviewed teammate code thoughtfully.",
    "Turned rough wireframes into polished, accessible components with great test coverage.",
    "Proactive problem-solver during crunch week; always kept the team unblocked.",
    "Great product sense and crisp written updates throughout the entire build.",
)

NOTIFICATION_PREF_TYPES: Final[tuple[str, ...]] = (
    "application.received",
    "application.decided",
    "invitation.received",
    "task.assigned",
    "discussion.replied",
)

PROJECT_STATUS_PLAN: Final[tuple[str, ...]] = (
    *("open",) * 34,
    *("in_progress",) * 20,
    *("completed",) * 14,
    *("draft",) * 8,
    *("archived",) * 4,
)


@dataclass(frozen=True)
class SeedDataset:
    """In-memory normalized seed bundle ready for ORM persistence or verification."""

    skills: list[Skill]
    skill_aliases: list[SkillAlias]
    users: list[User]
    profiles: list[Profile]
    user_skills: list[UserSkill]
    portfolio_items: list[PortfolioItem]
    projects: list[Project]
    project_roles: list[ProjectRole]
    role_skills: list[RoleSkill]
    applications: list[Application]
    invitations: list[Invitation]
    memberships: list[Membership]
    bookmarks: list[Bookmark]
    milestones: list[Milestone]
    tasks: list[Task]
    task_comments: list[TaskComment]
    discussions: list[Discussion]
    discussion_comments: list[DiscussionComment]
    activity_events: list[ActivityEvent]
    notifications: list[Notification]
    notification_preferences: list[NotificationPreference]
    reviews: list[Review]


@dataclass(frozen=True)
class SeedSummary:
    """Summary counts returned by ``seed_database``."""

    skipped: bool
    skills: int
    skill_aliases: int
    users: int
    admins: int
    projects: int
    project_roles: int
    applications: int
    memberships: int
    tasks: int
    reviews: int


def _next_uuid(rng: random.Random) -> uuid.UUID:
    """Return a deterministic UUIDv4 value derived from ``rng``."""
    raw = rng.getrandbits(128)
    raw = (raw & ~(0xF << 76)) | (0x4 << 76)
    raw = (raw & ~(0x3 << 62)) | (0x2 << 62)
    return uuid.UUID(int=raw)


def _compute_completeness(
    *,
    headline: str | None,
    bio: str | None,
    location: str | None,
    has_avatar: bool,
    interests_count: int,
    has_links: bool,
) -> int:
    """Return a weighted 0-100 profile completeness score."""
    score = 25  # username + full_name + availability baseline
    if headline:
        score += 15
    if bio:
        score += 20
    if location:
        score += 10
    if has_avatar:
        score += 10
    if interests_count > 0:
        score += 10
    if has_links:
        score += 10
    return min(score, 100)


def _build_skills_and_aliases(
    rng: random.Random,
) -> tuple[list[Skill], list[SkillAlias], dict[str, Skill]]:
    skills: list[Skill] = []
    by_slug: dict[str, Skill] = {}
    for name, slug, category in SKILL_CATALOG:
        skill = Skill(
            id=_next_uuid(rng),
            name=name,
            slug=slug,
            category=category,
            is_active=True,
        )
        skills.append(skill)
        by_slug[slug] = skill

    aliases: list[SkillAlias] = []
    for slug, alias_text in SKILL_ALIASES_MAP:
        skill = by_slug[slug]
        aliases.append(
            SkillAlias(
                id=_next_uuid(rng),
                skill_id=skill.id,
                alias=alias_text,
            )
        )
    return skills, aliases, by_slug


def _build_users_and_profiles(
    rng: random.Random,
    skills: list[Skill],
    now: datetime,
) -> tuple[
    list[User],
    list[Profile],
    list[UserSkill],
    list[PortfolioItem],
    list[NotificationPreference],
    list[User],
]:
    users: list[User] = []
    profiles: list[Profile] = []
    user_skills: list[UserSkill] = []
    portfolio_items: list[PortfolioItem] = []
    notification_preferences: list[NotificationPreference] = []
    active_members: list[User] = []

    admin_specs = (
        ("admin@creatorconnect.dev", "cc_admin", "Aarav Mehta", "Platform Lead"),
        ("moderator@creatorconnect.dev", "cc_moderator", "Maya Chen", "Trust & Safety Lead"),
    )
    for admin_email, admin_username, admin_full_name, admin_headline in admin_specs:
        uid = _next_uuid(rng)
        admin = User(
            id=uid,
            email=admin_email,
            password_hash=DEV_PLACEHOLDER_PASSWORD_HASH,
            role="admin",
            is_active=True,
            email_verified_at=now - timedelta(days=90),
            last_login_at=now - timedelta(hours=3),
            deleted_at=None,
        )
        users.append(admin)
        profiles.append(
            Profile(
                id=_next_uuid(rng),
                user_id=uid,
                username=admin_username,
                full_name=admin_full_name,
                headline=admin_headline,
                bio="Maintaining community health and the shared skills catalog on CreatorConnect.",
                location="Remote (UTC)",
                avatar_url=None,
                experience_level="advanced",
                availability_hours_per_week=20,
                open_to_collaborate=False,
                interests=["community-building", "developer-tools"],
                links={"github": f"https://github.com/{admin_username}"},
                profile_completeness=90,
            )
        )

    domains = ("creatorconnect.test", "campusmail.dev", "buildclub.io", "studiohub.dev")
    levels = ("beginner", "intermediate", "advanced")
    level_weights = (0.3, 0.5, 0.2)

    for idx in range(300):
        first = FIRST_NAMES[idx % len(FIRST_NAMES)]
        last_raw = LAST_NAMES[(idx * 7 + idx // len(FIRST_NAMES)) % len(LAST_NAMES)]
        last = last_raw.capitalize()
        uid = _next_uuid(rng)
        handle_base = f"{first.lower()}_{last.lower()}".replace(" ", "_")
        username = f"{handle_base[:22]}_{idx + 1:03d}"
        email = f"{first.lower()}.{last.lower()}.{idx + 1:03d}@{domains[idx % len(domains)]}"

        is_deleted = idx >= 298
        is_active = not is_deleted and idx < 294
        is_verified = (idx % 9 != 0) and not is_deleted
        created_days_ago = rng.randint(5, 160)

        user = User(
            id=uid,
            email=email,
            password_hash=DEV_PLACEHOLDER_PASSWORD_HASH,
            role="member",
            is_active=is_active,
            email_verified_at=(now - timedelta(days=created_days_ago - 1)) if is_verified else None,
            last_login_at=(now - timedelta(days=rng.randint(0, 14))) if is_active else None,
            deleted_at=(now - timedelta(days=2)) if is_deleted else None,
        )
        users.append(user)
        if is_active and is_verified:
            active_members.append(user)

        level = rng.choices(levels, weights=level_weights, k=1)[0]
        headline = rng.choice(HEADLINES_BY_LEVEL[level]) if idx % 10 != 0 else None
        has_bio = idx % 7 != 0
        bio = (
            f"Experienced working in small cross-functional software teams. "
            f"Currently focused on {level}-level delivery and weekly code/design reviews."
            if has_bio
            else None
        )
        location = LOCATIONS[idx % len(LOCATIONS)] if idx % 8 != 0 else None
        interests = rng.sample(INTEREST_TAGS, k=rng.randint(2, 4))
        links = (
            {"github": f"https://github.com/{username}", "portfolio": f"https://{username}.dev"}
            if idx % 3 == 0
            else ({"github": f"https://github.com/{username}"} if idx % 5 != 0 else {})
        )
        availability = rng.choice((5, 8, 10, 12, 15, 20, 25, 30, 40))

        profiles.append(
            Profile(
                id=_next_uuid(rng),
                user_id=uid,
                username=username,
                full_name=f"{first} {last}",
                headline=headline,
                bio=bio,
                location=location,
                avatar_url=None,
                experience_level=level,
                availability_hours_per_week=availability,
                open_to_collaborate=is_active and (rng.random() < 0.78),
                interests=interests,
                links=links,
                profile_completeness=_compute_completeness(
                    headline=headline,
                    bio=bio,
                    location=location,
                    has_avatar=False,
                    interests_count=len(interests),
                    has_links=bool(links),
                ),
            )
        )

        chosen_skills = rng.sample(skills, k=rng.randint(3, 7))
        for skill in chosen_skills:
            base_prof = {"beginner": (1, 3), "intermediate": (2, 4), "advanced": (3, 5)}[level]
            proficiency = rng.randint(base_prof[0], base_prof[1])
            years = Decimal(str(round(rng.uniform(0.5, 8.0), 1)))
            user_skills.append(
                UserSkill(
                    id=_next_uuid(rng),
                    user_id=uid,
                    skill_id=skill.id,
                    proficiency=proficiency,
                    years_experience=years,
                )
            )

        if is_active and rng.random() < 0.7:
            for order in range(rng.randint(1, 2)):
                title_base = PORTFOLIO_TITLES[(idx + order) % len(PORTFOLIO_TITLES)]
                portfolio_items.append(
                    PortfolioItem(
                        id=_next_uuid(rng),
                        user_id=uid,
                        title=f"{title_base} v{order + 1}",
                        description=(
                            "Built to explore clean UX patterns and maintainable architecture."
                        ),
                        project_url=f"https://demo.{username}.dev/work-{order + 1}",
                        repository_url=f"https://github.com/{username}/work-{order + 1}",
                        image_urls=[],
                        tags=rng.sample(INTEREST_TAGS, k=2),
                        display_order=order,
                        linked_project_id=None,
                    )
                )

        if idx < 80:
            for notif_type in NOTIFICATION_PREF_TYPES:
                notification_preferences.append(
                    NotificationPreference(
                        id=_next_uuid(rng),
                        user_id=uid,
                        type=notif_type,
                        in_app=True,
                        email=(idx % 2 == 0),
                    )
                )

    return users, profiles, user_skills, portfolio_items, notification_preferences, active_members


def _build_projects_and_collaboration(
    rng: random.Random,
    active_members: list[User],
    skills: list[Skill],
    skills_by_slug: dict[str, Skill],
    portfolio_items: list[PortfolioItem],
    now: datetime,
) -> tuple[
    list[Project],
    list[ProjectRole],
    list[RoleSkill],
    list[Application],
    list[Invitation],
    list[Membership],
    list[Bookmark],
    list[Milestone],
    list[Task],
    list[TaskComment],
    list[Discussion],
    list[DiscussionComment],
    list[ActivityEvent],
    list[Notification],
    list[Review],
]:
    projects: list[Project] = []
    project_roles: list[ProjectRole] = []
    role_skills: list[RoleSkill] = []
    applications: list[Application] = []
    invitations: list[Invitation] = []
    memberships: list[Membership] = []
    bookmarks: list[Bookmark] = []
    milestones: list[Milestone] = []
    tasks: list[Task] = []
    task_comments: list[TaskComment] = []
    discussions: list[Discussion] = []
    discussion_comments: list[DiscussionComment] = []
    activity_events: list[ActivityEvent] = []
    notifications: list[Notification] = []
    reviews: list[Review] = []

    portfolio_by_user: dict[uuid.UUID, list[PortfolioItem]] = {}
    for p_item in portfolio_items:
        portfolio_by_user.setdefault(p_item.user_id, []).append(p_item)

    bookmark_pairs: set[tuple[uuid.UUID, uuid.UUID]] = set()
    cohort_modifiers = ("Spring", "Campus", "Open", "Core", "Cloud", "Studio", "Field", "NextGen")

    for p_idx, status in enumerate(PROJECT_STATUS_PLAN):
        arch_title, category, summary, base_tags = PROJECT_ARCHETYPES[
            p_idx % len(PROJECT_ARCHETYPES)
        ]
        cohort = cohort_modifiers[(p_idx // len(PROJECT_ARCHETYPES)) % len(cohort_modifiers)]
        title = f"{cohort} {arch_title}" if p_idx >= len(PROJECT_ARCHETYPES) else arch_title
        slug = f"{title.lower().replace(' ', '-')}-{p_idx + 1:02d}"
        owner = active_members[(p_idx * 3) % len(active_members)]
        pid = _next_uuid(rng)

        if status == "completed":
            stage = "launched"
        elif status == "in_progress":
            stage = rng.choice(("prototype", "building"))
        elif status == "open":
            stage = rng.choice(("idea", "prototype", "building"))
        else:
            stage = "idea"

        published_at = (
            None
            if status == "draft"
            else now
            - timedelta(days=rng.randint(15, 95) if status != "open" else rng.randint(1, 30))
        )
        completed_at = now - timedelta(days=rng.randint(2, 14)) if status == "completed" else None

        project = Project(
            id=pid,
            owner_id=owner.id,
            title=title[:100],
            slug=slug[:140],
            summary=summary[:240],
            description=(
                f"{summary} Built asynchronously by a small student and indie team with clear "
                f"role expectations, weekly milestones, and clean documentation from day one."
            ),
            category=category,
            stage=stage,
            status=status,
            is_remote=(p_idx % 5 != 0),
            location=None if p_idx % 5 != 0 else LOCATIONS[p_idx % len(LOCATIONS)],
            expected_duration=rng.choice(("4 weeks", "6 weeks", "8 weeks", "12 weeks")),
            weekly_commitment_hours=rng.choice((5, 8, 10, 12, 15, 20)),
            cover_image_url=None,
            repository_url=f"https://github.com/creatorconnect-samples/{slug}"
            if status != "draft"
            else None,
            website_url=f"https://{slug}.example.dev" if status == "completed" else None,
            tags=list(base_tags),
            published_at=published_at,
            completed_at=completed_at,
            deleted_at=None,
        )
        projects.append(project)

        owner_membership = Membership(
            id=_next_uuid(rng),
            project_id=pid,
            user_id=owner.id,
            role_id=None,
            is_owner=True,
            joined_at=published_at or (now - timedelta(days=2)),
        )
        memberships.append(owner_membership)

        project_member_ids: set[uuid.UUID] = {owner.id}
        project_team_users: list[User] = [owner]

        chosen_roles = rng.sample(ROLE_TEMPLATES, k=rng.randint(2, 3))
        this_project_roles: list[ProjectRole] = []
        for r_title, r_desc, preferred_slugs in chosen_roles:
            slots = rng.randint(1, 2)
            role = ProjectRole(
                id=_next_uuid(rng),
                project_id=pid,
                title=r_title,
                description=r_desc,
                slots=slots,
                filled_count=0,
                experience_level=rng.choice(("beginner", "intermediate", "advanced")),
                is_open=status in ("open", "in_progress"),
            )
            project_roles.append(role)
            this_project_roles.append(role)

            used_skill_ids: set[uuid.UUID] = set()
            for idx_s, s_slug in enumerate(preferred_slugs):
                skill_obj = skills_by_slug.get(s_slug, rng.choice(skills))
                if skill_obj.id in used_skill_ids:
                    continue
                used_skill_ids.add(skill_obj.id)
                role_skills.append(
                    RoleSkill(
                        id=_next_uuid(rng),
                        role_id=role.id,
                        skill_id=skill_obj.id,
                        importance="required" if idx_s < 2 else "nice_to_have",
                    )
                )

        if status in ("open", "in_progress", "completed"):
            candidate_pool = [u for u in active_members if u.id != owner.id]
            applicants_sample = rng.sample(candidate_pool, k=min(8, len(candidate_pool)))
            cursor = 0
            for role in this_project_roles:
                target_fills = (
                    role.slots
                    if status == "completed"
                    else (1 if status == "in_progress" else rng.randint(0, role.slots - 1))
                )
                for _ in range(rng.randint(1, 2)):
                    if cursor >= len(applicants_sample):
                        break
                    applicant = applicants_sample[cursor]
                    cursor += 1
                    can_accept = (
                        role.filled_count < target_fills
                        and role.filled_count < role.slots
                        and applicant.id not in project_member_ids
                    )
                    if can_accept:
                        app_status = "accepted"
                        role.filled_count += 1
                        project_member_ids.add(applicant.id)
                        project_team_users.append(applicant)
                        memberships.append(
                            Membership(
                                id=_next_uuid(rng),
                                project_id=pid,
                                user_id=applicant.id,
                                role_id=role.id,
                                is_owner=False,
                                joined_at=now - timedelta(days=rng.randint(5, 25)),
                            )
                        )
                        notifications.append(
                            Notification(
                                id=_next_uuid(rng),
                                user_id=applicant.id,
                                type="application.accepted",
                                title=f"Welcome to {title}",
                                body=f"Your application for {role.title} was accepted.",
                                link=f"/projects/{pid}/workspace",
                                data={"project_id": str(pid), "role_id": str(role.id)},
                                read_at=now - timedelta(days=1) if rng.random() < 0.6 else None,
                            )
                        )
                    else:
                        app_status = (
                            "pending" if status == "open" else rng.choice(("rejected", "withdrawn"))
                        )
                        if app_status == "pending":
                            notifications.append(
                                Notification(
                                    id=_next_uuid(rng),
                                    user_id=owner.id,
                                    type="application.received",
                                    title=f"New application for {role.title}",
                                    body=f"A contributor applied to join {title}.",
                                    link=f"/projects/{pid}/applications",
                                    data={"project_id": str(pid), "role_id": str(role.id)},
                                    read_at=None,
                                )
                            )

                    linked_portfolio = portfolio_by_user.get(applicant.id, [])
                    applications.append(
                        Application(
                            id=_next_uuid(rng),
                            role_id=role.id,
                            project_id=pid,
                            applicant_id=applicant.id,
                            portfolio_item_id=linked_portfolio[0].id if linked_portfolio else None,
                            message=(
                                f"Excited to join {title} as {role.title}; I have experience "
                                f"shipping similar collaborative projects."
                            ),
                            status=app_status,
                            decided_by=owner.id if app_status in ("accepted", "rejected") else None,
                            decided_at=(
                                now - timedelta(days=rng.randint(1, 10))
                                if app_status in ("accepted", "rejected")
                                else None
                            ),
                            decision_note=(
                                "Strong portfolio fit."
                                if app_status == "accepted"
                                else ("Role filled for now." if app_status == "rejected" else None)
                            ),
                        )
                    )
                role.is_open = (status in ("open", "in_progress")) and (
                    role.filled_count < role.slots
                )

        if status == "open" and this_project_roles:
            invite_role = this_project_roles[0]
            invitee = rng.choice([u for u in active_members if u.id not in project_member_ids])
            invitations.append(
                Invitation(
                    id=_next_uuid(rng),
                    role_id=invite_role.id,
                    project_id=pid,
                    invitee_id=invitee.id,
                    invited_by=owner.id,
                    message=f"Would love your perspective on {title}!",
                    status="pending" if p_idx % 2 == 0 else "declined",
                    expires_at=now + timedelta(days=10),
                    responded_at=None if p_idx % 2 == 0 else now - timedelta(days=1),
                )
            )

        if status in ("open", "in_progress"):
            for bookmarker in rng.sample(active_members, k=3):
                pair = (bookmarker.id, pid)
                if bookmarker.id != owner.id and pair not in bookmark_pairs:
                    bookmark_pairs.add(pair)
                    bookmarks.append(
                        Bookmark(id=_next_uuid(rng), user_id=bookmarker.id, project_id=pid)
                    )

        if status in ("in_progress", "completed"):
            ms_titles = ("Project Setup & Specs", "Core Build Sprint", "QA & Launch Readiness")
            created_milestones: list[Milestone] = []
            for order_idx, ms_title in enumerate(ms_titles):
                is_done = status == "completed" or order_idx == 0
                ms = Milestone(
                    id=_next_uuid(rng),
                    project_id=pid,
                    title=ms_title,
                    description=f"Deliverables for {ms_title.lower()} on {title}.",
                    due_date=date(2026, 4, 1) + timedelta(days=14 * order_idx),
                    status="done" if is_done else "open",
                    display_order=order_idx,
                    completed_at=(now - timedelta(days=7 - order_idx)) if is_done else None,
                )
                milestones.append(ms)
                created_milestones.append(ms)

            task_titles = (
                "Define database & API contract",
                "Set up component skeleton and theme tokens",
                "Implement primary workflow view",
                "Add unit and integration test coverage",
                "Polish empty states and accessibility checks",
            )
            for t_idx, t_title in enumerate(task_titles):
                t_status = (
                    "done"
                    if status == "completed"
                    else ("done", "review", "in_progress", "todo", "todo")[t_idx]
                )
                assignee = project_team_users[t_idx % len(project_team_users)]
                milestone_id = created_milestones[min(t_idx // 2, len(created_milestones) - 1)].id
                task = Task(
                    id=_next_uuid(rng),
                    project_id=pid,
                    milestone_id=milestone_id,
                    title=t_title,
                    description=f"Scoped work item for {title}.",
                    status=t_status,
                    priority=("high", "medium", "urgent", "medium", "low")[t_idx],
                    assignee_id=assignee.id,
                    created_by=owner.id,
                    due_date=date(2026, 4, 5) + timedelta(days=t_idx * 4),
                    position=Decimal("1000.000000") * (t_idx + 1),
                    completed_at=(now - timedelta(days=2)) if t_status == "done" else None,
                )
                tasks.append(task)
                if t_idx == 0:
                    task_comments.append(
                        TaskComment(
                            id=_next_uuid(rng),
                            task_id=task.id,
                            author_id=assignee.id,
                            body="Initial implementation is up for review; feedback welcome.",
                        )
                    )

            disc = Discussion(
                id=_next_uuid(rng),
                project_id=pid,
                author_id=owner.id,
                title=f"Kickoff Notes & Working Agreements — {title}",
                body=(
                    "Let's keep async check-ins concise on Tuesdays and Fridays inside this thread."
                ),
                is_pinned=True,
                is_announcement=True,
            )
            discussions.append(disc)
            if len(project_team_users) > 1:
                discussion_comments.append(
                    DiscussionComment(
                        id=_next_uuid(rng),
                        discussion_id=disc.id,
                        author_id=project_team_users[1].id,
                        body="Sounds good! Added my notes to the first milestone checklist.",
                    )
                )

            activity_events.append(
                ActivityEvent(
                    id=_next_uuid(rng),
                    project_id=pid,
                    actor_id=owner.id,
                    type="project.started",
                    target_type="project",
                    target_id=pid,
                    summary=f"Workspace initialized for {title}.",
                )
            )

        if status == "completed" and len(project_team_users) >= 2:
            reviewer_pairs = [
                (project_team_users[0], project_team_users[1]),
                (project_team_users[1], project_team_users[0]),
            ]
            for reviewer, reviewee in reviewer_pairs:
                reviews.append(
                    Review(
                        id=_next_uuid(rng),
                        project_id=pid,
                        reviewer_id=reviewer.id,
                        reviewee_id=reviewee.id,
                        rating=rng.choices((5, 4, 3), weights=(0.6, 0.3, 0.1), k=1)[0],
                        comment=rng.choice(REVIEW_COMMENTS),
                    )
                )
            for item in portfolio_by_user.get(owner.id, [])[:1]:
                item.linked_project_id = pid

    return (
        projects,
        project_roles,
        role_skills,
        applications,
        invitations,
        memberships,
        bookmarks,
        milestones,
        tasks,
        task_comments,
        discussions,
        discussion_comments,
        activity_events,
        notifications,
        reviews,
    )


def build_seed_dataset(
    *,
    seed: int = 20260315,
    reference_time: datetime = DEFAULT_REFERENCE_TIME,
) -> SeedDataset:
    """Build a deterministic, constraint-consistent CreatorConnect dataset."""
    rng = random.Random(seed)
    skills, skill_aliases, skills_by_slug = _build_skills_and_aliases(rng)
    (
        users,
        profiles,
        user_skills,
        portfolio_items,
        notification_preferences,
        active_members,
    ) = _build_users_and_profiles(rng, skills, reference_time)

    (
        projects,
        project_roles,
        role_skills,
        applications,
        invitations,
        memberships,
        bookmarks,
        milestones,
        tasks,
        task_comments,
        discussions,
        discussion_comments,
        activity_events,
        notifications,
        reviews,
    ) = _build_projects_and_collaboration(
        rng=rng,
        active_members=active_members,
        skills=skills,
        skills_by_slug=skills_by_slug,
        portfolio_items=portfolio_items,
        now=reference_time,
    )

    return SeedDataset(
        skills=skills,
        skill_aliases=skill_aliases,
        users=users,
        profiles=profiles,
        user_skills=user_skills,
        portfolio_items=portfolio_items,
        projects=projects,
        project_roles=project_roles,
        role_skills=role_skills,
        applications=applications,
        invitations=invitations,
        memberships=memberships,
        bookmarks=bookmarks,
        milestones=milestones,
        tasks=tasks,
        task_comments=task_comments,
        discussions=discussions,
        discussion_comments=discussion_comments,
        activity_events=activity_events,
        notifications=notifications,
        notification_preferences=notification_preferences,
        reviews=reviews,
    )


def reset_database(session: Session) -> None:
    """Truncate all application tables in PostgreSQL with identity reset."""
    table_names = [f'"{table.name}"' for table in Base.metadata.sorted_tables]
    if not table_names:
        return
    truncate_sql = f"TRUNCATE TABLE {', '.join(table_names)} RESTART IDENTITY CASCADE"
    session.execute(text(truncate_sql))
    session.flush()


def seed_database(
    session: Session,
    *,
    reset: bool = False,
    seed: int = 20260315,
) -> SeedSummary:
    """Populate the database idempotently, optionally resetting all data first."""
    if reset:
        reset_database(session)
    else:
        existing_users = session.scalar(select(func.count(User.id))) or 0
        existing_skills = session.scalar(select(func.count(Skill.id))) or 0
        if existing_users > 0 or existing_skills > 0:
            return SeedSummary(
                skipped=True,
                skills=existing_skills,
                skill_aliases=0,
                users=existing_users,
                admins=0,
                projects=0,
                project_roles=0,
                applications=0,
                memberships=0,
                tasks=0,
                reviews=0,
            )

    dataset = build_seed_dataset(seed=seed)

    # Flush parent entities in strict topological FK order.
    session.add_all(dataset.skills)
    session.add_all(dataset.users)
    session.flush()

    session.add_all(dataset.skill_aliases)
    session.add_all(dataset.profiles)
    session.add_all(dataset.user_skills)
    session.add_all(dataset.projects)
    session.add_all(dataset.notification_preferences)
    session.flush()

    session.add_all(dataset.portfolio_items)
    session.add_all(dataset.project_roles)
    session.add_all(dataset.bookmarks)
    session.add_all(dataset.milestones)
    session.add_all(dataset.discussions)
    session.add_all(dataset.activity_events)
    session.flush()

    session.add_all(dataset.role_skills)
    session.add_all(dataset.applications)
    session.add_all(dataset.invitations)
    session.add_all(dataset.memberships)
    session.add_all(dataset.tasks)
    session.add_all(dataset.discussion_comments)
    session.add_all(dataset.notifications)
    session.add_all(dataset.reviews)
    session.flush()

    session.add_all(dataset.task_comments)
    session.flush()

    admin_count = sum(1 for user in dataset.users if user.role == "admin")
    return SeedSummary(
        skipped=False,
        skills=len(dataset.skills),
        skill_aliases=len(dataset.skill_aliases),
        users=len(dataset.users),
        admins=admin_count,
        projects=len(dataset.projects),
        project_roles=len(dataset.project_roles),
        applications=len(dataset.applications),
        memberships=len(dataset.memberships),
        tasks=len(dataset.tasks),
        reviews=len(dataset.reviews),
    )


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for seeding or resetting the local database."""
    parser = argparse.ArgumentParser(description="Seed realistic sample data into CreatorConnect.")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Truncate existing data before reseeding.",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=20260315,
        help="Random seed for deterministic dataset generation.",
    )
    args = parser.parse_args(argv)

    session_factory = get_session_factory()
    with session_factory() as session:
        summary = seed_database(session, reset=args.reset, seed=args.seed)
        session.commit()

    if summary.skipped:
        print(
            f"Seed skipped: database already has {summary.users} users and "
            f"{summary.skills} skills (pass --reset to truncate and reseed)."
        )
    else:
        print(
            f"Seed complete: {summary.skills} skills ({summary.skill_aliases} aliases), "
            f"{summary.users} users ({summary.admins} admins), {summary.projects} projects, "
            f"{summary.project_roles} roles, {summary.memberships} memberships, "
            f"{summary.applications} applications, {summary.tasks} tasks, "
            f"{summary.reviews} reviews."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
