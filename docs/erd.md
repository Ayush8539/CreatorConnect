# CreatorConnect Database Schema & ERD (Phase 3)

Normalized PostgreSQL 16 schema managed via SQLAlchemy 2 ORM models in `backend/app/models/` and versioned Alembic migrations in `backend/alembic/versions/` (`0001_baseline` → `0002_initial_schema`).

## Global Design Rules

- **Primary Keys:** Every table uses a UUID v4 primary key (`id uuid PRIMARY KEY`).
- **Timestamps:** Every table uses UTC timezone-aware `created_at` and `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
- **Enumerated Columns:** Stored as `varchar` with explicit PostgreSQL `CHECK` constraints (`ck_*`) rather than native Postgres `ENUM` types so values stay simple to evolve via migrations.
- **Explicit Foreign Keys:** All 39+ foreign keys specify explicit `ON DELETE` rules (`CASCADE`, `RESTRICT`, or `SET NULL`).
- **Soft Deletes:** `deleted_at timestamptz` is present **only** on `users` and `projects`.
- **Full-Text Search:** `projects.search_vector` is a `GENERATED ALWAYS AS ... STORED` `tsvector` built from `title`, `summary`, `description`, and `cc_join_tags(tags)` (an `IMMUTABLE` SQL wrapper over `array_to_string`) indexed with GIN (`ix_projects_search_vector`).

---

## Domain Diagrams

### 1. Identity, Profiles & Curated Skills

```mermaid
erDiagram
    users ||--o| profiles : owns
    users ||--o{ sessions : authenticates
    users ||--o{ email_verification_tokens : verifies
    users ||--o{ password_reset_tokens : resets
    users ||--o{ audit_logs : triggers
    users ||--o{ user_skills : has
    skills ||--o{ user_skills : categorized_in
    skills ||--o{ skill_aliases : aliased_by
    users ||--o{ portfolio_items : showcases
    projects ||--o{ portfolio_items : linked_to

    users {
        uuid id PK
        string email
        text password_hash
        string role
        boolean is_active
        timestamptz email_verified_at
        timestamptz last_login_at
        timestamptz deleted_at
    }
    profiles {
        uuid id PK
        uuid user_id FK
        string username
        string full_name
        string experience_level
        smallint availability_hours_per_week
        boolean open_to_collaborate
        smallint profile_completeness
    }
    skills {
        uuid id PK
        string name
        string slug
        string category
        boolean is_active
    }
```

### 2. Projects, Roles, Applications & Team Membership

```mermaid
erDiagram
    users ||--o{ projects : owns
    projects ||--o{ project_roles : defines
    project_roles ||--o{ role_skills : requires
    skills ||--o{ role_skills : matched_to
    users ||--o{ bookmarks : saves
    projects ||--o{ bookmarks : saved_by
    project_roles ||--o{ applications : receives
    users ||--o{ applications : submits
    portfolio_items ||--o{ applications : attaches
    project_roles ||--o{ invitations : targets
    users ||--o{ invitations : receives
    projects ||--o{ memberships : contains
    users ||--o{ memberships : joins
    project_roles ||--o{ memberships : fills

    projects {
        uuid id PK
        uuid owner_id FK
        string title
        string slug
        string category
        string stage
        string status
        tsvector search_vector
        timestamptz deleted_at
    }
    project_roles {
        uuid id PK
        uuid project_id FK
        string title
        smallint slots
        smallint filled_count
        string experience_level
        boolean is_open
    }
    applications {
        uuid id PK
        uuid role_id FK
        uuid project_id FK
        uuid applicant_id FK
        uuid portfolio_item_id FK
        string status
    }
    memberships {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        uuid role_id FK
        boolean is_owner
    }
```

### 3. Collaboration Workspace, Engagement & Moderation

```mermaid
erDiagram
    projects ||--o{ milestones : tracks
    milestones ||--o{ tasks : groups
    projects ||--o{ tasks : organizes
    tasks ||--o{ task_comments : discusses
    projects ||--o{ discussions : hosts
    discussions ||--o{ discussion_comments : replies
    projects ||--o{ activity_events : records
    users ||--o{ notifications : receives
    users ||--o{ notification_preferences : configures
    projects ||--o{ reviews : scopes
    users ||--o{ reviews : rates
    users ||--o{ reports : files
    users ||--o{ interaction_events : logs

    tasks {
        uuid id PK
        uuid project_id FK
        uuid milestone_id FK
        uuid assignee_id FK
        uuid created_by FK
        string status
        string priority
        numeric position
    }
    reviews {
        uuid id PK
        uuid project_id FK
        uuid reviewer_id FK
        uuid reviewee_id FK
        smallint rating
    }
    reports {
        uuid id PK
        uuid reporter_id FK
        string target_type
        uuid target_id
        string reason
        string status
    }
```

---

## Complete Table Reference (29 Tables)

### Identity & Security (`identity.py`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `users` | Account credentials, role (`member`/`admin`), verification, soft delete | `ck_users_role`, unique lower functional index `uq_users_email_lower`, `ix_users_role_active` |
| `sessions` | Rotating refresh token families for reuse detection | `token_hash` unique, `user_id` (`CASCADE`), indexes on `user_id`, `family_id`, `expires_at` |
| `email_verification_tokens` | Single-use hashed verification tokens | `token_hash` unique, `user_id` (`CASCADE`), `ix_email_verification_tokens_user_id` |
| `password_reset_tokens` | Single-use hashed password reset tokens | `token_hash` unique, `user_id` (`CASCADE`), `ix_password_reset_tokens_user_id` |
| `audit_logs` | Security and moderation audit trail (`metadata` JSONB) | `actor_id` (`SET NULL`), indexes on `actor_id`, `(target_type, target_id)`, `created_at` |

### Profiles & Curated Skills (`profile.py`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `profiles` | Public bio, headline, experience level, weekly hours, links | `user_id` unique (`CASCADE`), username regex+length check, bio `<= 1000`, availability `1..40`, completeness `0..100`, `uq_profiles_username_lower` |
| `skills` | Curated taxonomy (`frontend`, `backend`, `mobile`, `data`, `design`, `devops`, `game`, `product`, `other`) | `ck_skills_category`, `slug` unique, `uq_skills_name_lower`, `ix_skills_category_active` |
| `skill_aliases` | Search aliases mapped to canonical skills | `skill_id` (`CASCADE`), `uq_skill_aliases_alias_lower` |
| `user_skills` | Creator skill proficiency (`1..5`) & years (`0..50`) | Unique `(user_id, skill_id)`, `ck_user_skills_proficiency`, `ck_user_skills_years`, `user_id` (`CASCADE`), `skill_id` (`RESTRICT`) |
| `portfolio_items` | Portfolio links & optional completed project link | `ck_portfolio_items_description_length`, `user_id` (`CASCADE`), `linked_project_id` (`SET NULL`), `ix_portfolio_items_user_order` |

### Projects, Roles & Bookmarks (`project.py`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `projects` | Project listing, lifecycle (`draft`/`open`/`in_progress`/`completed`/`archived`), full-text vector | `owner_id` (`RESTRICT`), `slug` unique, `ck_projects_stage`, `ck_projects_status`, `ck_projects_weekly_hours` (`1..60`), GIN index `ix_projects_search_vector`, btree `(status, published_at)` |
| `project_roles` | Open/filled roles on a project | `project_id` (`CASCADE`), `slots >= 1`, `filled_count BETWEEN 0 AND slots`, `ck_project_roles_experience_level`, `(project_id, is_open)` |
| `role_skills` | Required or nice-to-have skills for a role | Unique `(role_id, skill_id)`, `ck_role_skills_importance`, `role_id` (`CASCADE`), `skill_id` (`RESTRICT`) |
| `bookmarks` | Member saved projects | Unique `(user_id, project_id)`, both `CASCADE` |

### Recruitment & Team (`recruitment.py`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `applications` | Role applications (`pending`/`accepted`/`rejected`/`withdrawn`) | Unique `(role_id, applicant_id)`, `ck_applications_status`, `(project_id, status)`, `(applicant_id, status)` |
| `invitations` | Owner direct role invites (`pending`/`accepted`/`declined`/`cancelled`/`expired`) | Partial unique `uq_invitations_pending_role_invitee` (`status = 'pending'`), `(invitee_id, status)` |
| `memberships` | Accepted project collaborators & project owners | Unique `(project_id, user_id)`, `project_id` (`CASCADE`), `user_id` (`RESTRICT`), `role_id` (`SET NULL`) |

### Collaboration Workspace (`collaboration.py`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `milestones` | Project timeline checkpoints (`open`/`done`) | `project_id` (`CASCADE`), `ck_milestones_status`, `(project_id, display_order)` |
| `tasks` | Kanban board items (`todo`/`in_progress`/`review`/`done`, decimal positioning) | `project_id` (`CASCADE`), `milestone_id`/`assignee_id` (`SET NULL`), `created_by` (`RESTRICT`), `(project_id, status, position)` |
| `task_comments` | Comments inside task drawers | `task_id` (`CASCADE`), `author_id` (`RESTRICT`), `(task_id, created_at)` |
| `discussions` | Async team threads & pinned announcements | `project_id` (`CASCADE`), `author_id` (`RESTRICT`), `(project_id, is_pinned, created_at)` |
| `discussion_comments` | Replies on discussions | `discussion_id` (`CASCADE`), `author_id` (`RESTRICT`), `(discussion_id, created_at)` |
| `activity_events` | Workspace timeline feed (`actor_id` nullable `SET NULL`) | `project_id` (`CASCADE`), `(project_id, created_at)` |
| `attachments` | Schema slot for P2 file uploads (`task`/`discussion`) | `uploader_id` (`RESTRICT`), `ck_attachments_parent_type`, `ck_attachments_size_positive` |

### Notifications, Reviews, Moderation & Analytics (`engagement.py`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `notifications` | User alerts (`data` JSONB, `read_at`) | `user_id` (`CASCADE`), `(user_id, read_at, created_at)` |
| `notification_preferences` | Per-type `in_app` / `email` delivery preferences | Unique `(user_id, type)`, `user_id` (`CASCADE`) |
| `reviews` | Peer reviews on completed projects | Unique `(project_id, reviewer_id, reviewee_id)`, `rating BETWEEN 1 AND 5`, `reviewer_id <> reviewee_id`, `comment <= 500` |
| `reports` | Trust & safety queue (`open`/`reviewing`/`resolved`/`dismissed`) | Partial unique `uq_reports_open_reporter_target` (`status IN ('open', 'reviewing')`), status/reason/target checks |
| `interaction_events` | Silent behavioral log stored for future Phase 18 ML ranking | `user_id` (`SET NULL`), `(user_id, created_at)`, `(event_type, created_at)` |

---

## Local Migration & Seed Commands

- **Migrate schema:** `.\scripts\tasks.ps1 migrate` (or `make migrate`)
- **Seed idempotently:** `.\scripts\tasks.ps1 seed` (or `make seed`)
- **Truncate & reseed:** `.\scripts\tasks.ps1 reset-db` (or `make reset-db`)
- **Full tear-down & rebuild:** `cd backend && alembic downgrade base && alembic upgrade head && python -m app.scripts.seed --reset`
