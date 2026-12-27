# CreatorConnect — Conceptual Entity List (Phase 0)

This document defines the domain entities, key attributes, relationships, and business invariants agreed in Phase 0. Detailed PostgreSQL column types, constraints, and indexes will be designed in Phase 3.

---

## 1. Relationship Overview

```mermaid
erDiagram
    User ||--o| Profile : "has"
    User ||--o{ Session : "holds"
    User ||--o{ UserSkill : "lists"
    Skill ||--o{ UserSkill : "referenced by"
    User ||--o{ PortfolioItem : "owns"
    User ||--o{ Project : "owns"
    Project ||--o{ ProjectRole : "defines"
    ProjectRole ||--o{ RoleSkill : "requires"
    Skill ||--o{ RoleSkill : "referenced by"
    User ||--o{ Bookmark : "saves"
    Project ||--o{ Bookmark : "bookmarked in"
    ProjectRole ||--o{ Application : "receives"
    User ||--o{ Application : "submits"
    ProjectRole ||--o{ Invitation : "targets"
    User ||--o{ Invitation : "invited via"
    Project ||--o{ Membership : "has team"
    User ||--o{ Membership : "belongs to"
    Project ||--o{ Milestone : "tracks"
    Project ||--o{ Task : "contains"
    Project ||--o{ Discussion : "hosts"
    Project ||--o{ Review : "enables"
    User ||--o{ Notification : "receives"
    User ||--o{ Report : "submits"
```

---

## 2. Entities by Domain

### Identity & Security
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **User** | `id`, `email`, `password_hash`, `role` (`member`/`admin`), `is_active`, `email_verified_at`, `last_login_at`, `deleted_at` | Case-insensitive unique `email`. Admin cannot be created via public API. Account deletion anonymizes shared references. |
| **Session** | `id`, `user_id`, `token_hash`, `family_id`, `user_agent`, `ip_address`, `expires_at`, `revoked_at` | Tracks rotating refresh tokens; `family_id` enables token reuse detection. |
| **EmailVerificationToken** | `id`, `user_id`, `token_hash`, `expires_at`, `used_at` | Single-use, 24-hour expiry. |
| **PasswordResetToken** | `id`, `user_id`, `token_hash`, `expires_at`, `used_at` | Single-use, 1-hour expiry. |
| **AuditLog** | `id`, `actor_id`, `action`, `target_type`, `target_id`, `metadata`, `created_at` | Append-only record for security and moderation actions. |

### Profile, Skills & Portfolio
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **Profile** | `user_id`, `username`, `full_name`, `headline`, `bio`, `location`, `avatar_url`, `experience_level`, `availability_hours_per_week`, `open_to_collaborate`, `interests`, `links`, `profile_completeness` | 1:1 with `User`. Unique lowercase `username` (3–30 chars, non-reserved). |
| **Skill** | `id`, `name`, `slug`, `category`, `is_active` | Curated catalog (preventing free-text duplicates like `ReactJS` vs `React.js`). |
| **UserSkill** | `user_id`, `skill_id`, `proficiency` (1–5), `years_experience` | Unique `(user_id, skill_id)`. Max 30 skills per user. |
| **PortfolioItem** | `id`, `user_id`, `title`, `description`, `project_url`, `repository_url`, `image_urls`, `tags`, `display_order`, `linked_project_id` | Max 12 items per user. Can link back to a completed CreatorConnect project. |

### Projects & Roles
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **Project** | `id`, `owner_id`, `title`, `slug`, `summary`, `description`, `category`, `stage`, `status`, `is_remote`, `location`, `expected_duration`, `weekly_commitment_hours`, `cover_image_url`, `repository_url`, `website_url`, `tags`, `published_at`, `completed_at`, `deleted_at` | Unique `slug`. Only `open`, `in_progress`, `completed` are publicly visible. |
| **ProjectRole** | `id`, `project_id`, `title`, `description`, `slots`, `filled_count`, `experience_level`, `is_open` | `slots >= 1`; `0 <= filled_count <= slots`. |
| **RoleSkill** | `role_id`, `skill_id`, `importance` (`required` / `nice_to_have`) | Unique `(role_id, skill_id)`. |
| **Bookmark** | `user_id`, `project_id`, `created_at` | Unique `(user_id, project_id)`. Private to the user in MVP. |

### Recruitment & Team
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **Application** | `id`, `role_id`, `project_id`, `applicant_id`, `message`, `status`, `decided_by`, `decided_at`, `decision_note`, `created_at` | Unique `(role_id, applicant_id)`. Applicant cannot be owner. |
| **Invitation** *(P1)* | `id`, `role_id`, `project_id`, `invitee_id`, `invited_by`, `message`, `status`, `expires_at`, `responded_at` | Unique pending invitation per `(role_id, invitee_id)`. Expires after 14 days. |
| **Membership** | `id`, `project_id`, `user_id`, `role_id`, `is_owner`, `joined_at`, `left_at`, `removal_reason` | Unique `(project_id, user_id)`. Owner membership auto-created with project. |

### Collaboration (Private Workspace)
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **Milestone** | `id`, `project_id`, `title`, `description`, `due_date`, `status` (`open`/`done`), `display_order`, `completed_at` | Accessible only to current project members. |
| **Task** | `id`, `project_id`, `milestone_id`, `title`, `description`, `status` (`todo`/`in_progress`/`review`/`done`), `priority`, `assignee_id`, `created_by`, `due_date`, `position`, `completed_at` | `assignee_id` must belong to current project `Membership`. |
| **TaskComment** | `id`, `task_id`, `author_id`, `body`, `created_at` | Workspace-private; supports `@username` mentions. |
| **Discussion** | `id`, `project_id`, `author_id`, `title`, `body`, `is_pinned`, `is_announcement` | `is_announcement` restricted to project owner (P1). |
| **DiscussionComment** | `id`, `discussion_id`, `author_id`, `body`, `created_at` | Workspace-private thread reply. |
| **ActivityEvent** *(P1)* | `id`, `project_id`, `actor_id`, `type`, `target_type`, `target_id`, `summary`, `created_at` | Immutable timeline of workspace changes. |
| **Attachment** *(P2)* | `id`, `uploader_id`, `parent_type`, `parent_id`, `file_url`, `file_name`, `size`, `mime_type` | Size and type restricted; workspace-scoped. |

### Notifications, Trust & Moderation
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **Notification** | `id`, `user_id`, `type`, `title`, `body`, `link`, `data`, `read_at`, `created_at` | Created for every state change affecting another person. |
| **NotificationPreference** *(P1)* | `user_id`, `type`, `in_app`, `email` | Security notifications always send email regardless of toggle. |
| **Review** *(P1)* | `id`, `project_id`, `reviewer_id`, `reviewee_id`, `rating` (1–5), `comment`, `created_at` | Unique `(project_id, reviewer_id, reviewee_id)`. Project must be `completed`; both must be members; no self-review. |
| **Report** *(P1)* | `id`, `reporter_id`, `target_type`, `target_id`, `reason`, `details`, `status`, `handled_by`, `handled_at` | Max 1 open report per `(reporter_id, target)`. |

### Silent Analytics Hook (P0, used in Phase 18)
| Entity | Key Conceptual Attributes | Notes & Invariants |
|---|---|---|
| **InteractionEvent** | `id`, `user_id` (nullable), `event_type`, `target_type`, `target_id`, `metadata`, `created_at` | Write-only behavioral log (`project_view`, `search`, `bookmark`, `application_submit`, `profile_view`); no ML reads until Phase 18. |
