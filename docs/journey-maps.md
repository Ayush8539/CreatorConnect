# CreatorConnect — Owner & Contributor Journey Maps (Phase 0)

This document maps the end-to-end journeys for the two primary user paths: **Project Owner (Rohan)** and **Contributor (Aarav / Meera)**, including validation gates, edge cases, and notifications triggered.

---

## 1. Project Owner Journey (Rohan)

```mermaid
flowchart LR
    A["Sign up & verify email"] --> B["Complete onboarding profile"]
    B --> C["Create project draft (autosaved)"]
    C --> D["Define 1-8 roles & required skills"]
    D --> E{"Publish readiness check"}
    E -- "Fails" --> C
    E -- "Passes" --> F["Published (open) + owner membership"]
    F --> G["Review incoming applications / send invites"]
    G --> H["Atomic accept (row lock) fills role"]
    H --> I["Start work & coordinate in Workspace"]
    I --> J["Complete project"]
    J --> K["Review team & link portfolio"]
```

### Stage-by-Stage Breakdown

| Stage | Owner Action | System Behavior & Guardrails | Edge Cases & Error States | Notifications Triggered |
|---|---|---|---|---|
| **1. Account & Setup** | Registers with name, email, password; clicks email verification link; completes onboarding | Issues httpOnly cookies, generates unique username, sets verification token (24h). Blocks publish until email is verified | Duplicate email (`409`/`422`); unverified user tries to publish (`403` with prompt to verify/resend) | Verification email sent |
| **2. Project Drafting** | Opens 5-step wizard: Basics, Details (markdown + tags), Roles, Logistics, Review | Autosaves `draft` project; generates owner `membership`; hides draft from public discovery | Leaving mid-wizard preserves draft; non-owners hitting draft URL get `404` | None |
| **3. Publishing** | Clicks "Publish project" | Server validates ≥ 1 role, non-empty description (≥ 100 chars), ≥ 1 required skill across roles, verified email; generates unique slug; sets status `open` | Missing roles/skills/description (`422` checklist of missing items) | None |
| **4. Recruiting & Inviting** | Reviews applicants per role (with rule-based skill match & profile drawer); optionally sends invitations (P1) | Enforces role slot capacity; owner can edit details, increase slots, or decrease slots down to `filled_count` | Deleting role with pending apps auto-rejects them; role with accepted members cannot be deleted | Applicant notified on accept/reject; material project edits notify pending applicants; invitee notified on invitation |
| **5. Atomic Team Formation** | Clicks **Accept** on an applicant | Single transaction locks role row, verifies `pending` + `open` + `filled_count < slots`, sets `accepted`, inserts `membership`, increments `filled_count` (closes role if full) | Concurrent accepts on last slot: winner succeeds (`200`), others receive `409 Conflict` ("role is now full") | Applicant notified (`accepted` + email); Owner receives confirmation |
| **6. Execution (Workspace)** | Transitions project `open` → `in_progress`; creates tasks, milestones, announcements (P1); manages team | Only team members access workspace (`404` for non-members); removing a member requires reason, unassigns open tasks, reopens slot | Owner tries to leave own project (blocked by rule 9 — must transfer ownership or archive) | Task assignment & announcements notify members; removed member notified |
| **7. Completion & Wrap-up** | Marks project `completed` via confirmation modal | Confirmation lists open tasks; workspace tasks become read-only (discussions remain open 30 days); triggers review & portfolio prompts | Trying invalid state jump (e.g. `draft` → `completed`) returns `409` | All members receive completion notification + review/portfolio prompt |

---

## 2. Contributor Journey (Aarav / Meera)

```mermaid
flowchart LR
    A["Land on CreatorConnect & browse"] --> B["Register & verify email"]
    B --> C["Onboarding: skills, availability & portfolio"]
    C --> D["Discover via Search, Filters, Dashboard"]
    D --> E["View project detail & skill-match check"]
    E --> F{"Eligible to apply?"}
    F -- "No" --> D
    F -- "Yes" --> G["Submit application (50-1000 chars)"]
    G --> H["Track status (withdraw or get accepted)"]
    H -- "Accepted" --> I["Collaborate in Workspace"]
    I --> J["Project completes: portfolio & reviews"]
```

### Stage-by-Stage Breakdown

| Stage | Contributor Action | System Behavior & Guardrails | Edge Cases & Error States | Notifications Triggered |
|---|---|---|---|---|
| **1. Discovery (Visitor)** | Explores landing page and public `/projects` marketplace | Only published (`open`, `in_progress`, `completed`) projects returned; filters/sort synced in URL; silent view/search events queued | Logged-out user clicking Apply/Bookmark is redirected to login and returned to project | None |
| **2. Registration & Profile** | Registers, verifies email, completes onboarding (curated skills + proficiency, availability hrs/week, `open_to_collaborate`, portfolio items) | Validates curated skill IDs (max 30), image safety/EXIF strip on avatar, URL validation on links, calculates profile completeness | Turning `open_to_collaborate` off hides user from people directory and disables invitations | Verification email sent |
| **3. Matching & Shortlisting** | Checks logged-in dashboard ("Suggested projects" by skill overlap) and bookmarks interesting projects | Optimistic bookmark toggle; deduplicated view logging; rule-based overlap count displayed on cards | Empty search results show helpful filter-relaxation guidance | None |
| **4. Applying** | Opens role **Apply** modal, checks rule-based skill-gap panel, writes 50–1000 char message, links optional portfolio item, submits | Checks logged-in, verified email, project `open`, role open & not full, not owner, not member, no active app, not previously rejected | Re-applying after withdrawal reuses existing record (`withdrawn` → `pending`). Previously rejected user gets clear block | Owner notified of new application (in-app + email) |
| **5. Waiting / Invitations** | Tracks apps in `/applications` (Pending/Accepted/Rejected/Withdrawn); may withdraw `pending` app or accept/decline an invitation (P1) | Withdrawal allowed only from `pending`; invitation accept runs same atomic transaction as owner accept | Invitation expires automatically after 14 days | Owner notified if applicant withdraws or accepts/declines invitation |
| **6. Active Collaboration** | Enters `/workspace/:projectId`; creates/moves Kanban tasks, links milestones, joins discussions, checks notifications | Optimistic Kanban card move rolls back on error; assignee dropdown limited to team members; non-members blocked (`404`) | Contributor gets removed by owner → immediate loss of workspace access on next request (`404`) | Mention (`@username`), task assignment, milestone due soon, announcement notifications |
| **7. Completion & Reputation** | Receives completion prompt; adds pre-filled project to portfolio; leaves peer reviews (P1) | Average rating stays hidden until ≥ 3 reviews exist; 1 review per `(project, reviewer, reviewee)` within 30 days | Attempting self-review or reviewing non-teammate rejected (`403`/`422`) | Teammates notified when review prompt fires |
