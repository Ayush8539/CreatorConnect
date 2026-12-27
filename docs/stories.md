# CreatorConnect — User Stories & Acceptance Criteria (Phase 0)

This single document captures testable user stories for every module in the Phase 0 feature inventory (P0, P1, P2).  
**Personas:** Aarav (Contributor / CS Student), Meera (Contributor / UI Designer), Rohan (Project Owner), Platform Admin, Visitor (Logged out).

---

## 1. Accounts & Security (`ACC`)

### US-ACC-01 · Register account (P0)
**As a** Visitor, **I want** to register with my name, email, and password, **so that** I can create and join projects on CreatorConnect.
- **Acceptance Criteria:**
  - Email is validated and stored case-insensitively unique; duplicate emails are rejected cleanly.
  - Password must be at least 10 characters, include at least one letter and one digit, and must not match a common-password list.
  - A unique username (3–30 chars, lowercase letters/digits/`_`/`-`, non-reserved) is generated automatically from the user's name.
  - A single-use email verification token (24-hour expiry) is generated and an email verification message is queued.
  - User is logged in via `httpOnly` session cookies (no tokens accessible to browser JS) and sees an unverified-account banner until verified.

### US-ACC-02 · Login, logout, and session refresh (P0)
**As a** Member, **I want** to sign in, stay authenticated securely across visits, and sign out, **so that** my account stays protected.
- **Acceptance Criteria:**
  - Invalid email and wrong password return the same generic error message (preventing account enumeration) with rate limiting per IP and per email.
  - Refreshing a session rotates the refresh token and revokes the previous token; reusing a revoked refresh token revokes the entire token family and forces re-login.
  - Logging out revokes the current refresh token and clears cookies; "Log out everywhere" revokes all active sessions for the user.

### US-ACC-03 · Email verification gate (P0)
**As a** Member, **I want** to verify my email address and request a new verification link if needed, **so that** I can unlock applying and publishing actions.
- **Acceptance Criteria:**
  - Unverified users can log in, browse, and complete their profile, but receive a clear error (`403`) if attempting to apply to roles or publish projects.
  - Opening a valid, unexpired, unused verification link marks the account verified and invalidates the token.
  - Resending verification is rate-limited.

### US-ACC-04 · Password reset & password/email changes (P0)
**As a** Member, **I want** to reset a forgotten password and update my password or email when logged in, **so that** I maintain control of my account.
- **Acceptance Criteria:**
  - Forgot-password always returns a generic confirmation ("if that email exists, we sent a link") and issues a single-use token with 1-hour expiry.
  - Resetting password revokes all existing sessions.
  - Changing password requires the current password, revokes other sessions, and triggers a security notification/email.
  - Changing email requires password confirmation and verification of the new email address before switching.

### US-ACC-05 · Delete account with anonymization (P0)
**As a** Member, **I want** to delete my account permanently (with cooling-off option), **so that** my personal data is removed.
- **Acceptance Criteria:**
  - Account deletion requires password confirmation and displays clear consequences.
  - A user who still owns active (non-archived, non-completed) projects must transfer ownership or archive them first.
  - Personal data is removed/cleared, while collaborative records others depend on (discussions, comments, task/project history) remain attributed to `"Deleted user"`.

### US-ACC-06 · View and revoke active sessions (P1)
**As a** Member, **I want** to view my active sessions/devices and revoke individual ones, **so that** I can remove lost or unrecognized devices.
- **Acceptance Criteria:**
  - Active sessions list shows device/browser info, approximate location/IP context, and last active time.
  - Revoking a session invalidates that session's refresh token immediately.

---

## 2. Profile, Skills & Portfolio (`PRO`, `SKL`, `PRT`, `PUB`)

### US-PRO-01 · Complete onboarding wizard (P0)
**As a** new Member (Aarav / Meera), **I want** a guided onboarding flow after signup, **so that** my profile is ready to apply or recruit quickly.
- **Acceptance Criteria:**
  - Wizard covers Basics (name, avatar, headline, location), Skills (category → skill → proficiency), Interests & Availability, and Goal (find projects / find teammates / both).
  - Each step saves independently; users can skip and resume later.

### US-PRO-02 · Edit profile & availability (P0)
**As a** Member, **I want** to maintain my headline, bio, avatar, experience level, weekly availability, interests, external links, and collaboration toggle, **so that** teams understand my fit.
- **Acceptance Criteria:**
  - Full name (2–60 chars), username (3–30 chars, unique, non-reserved, rate-limited change window), headline (≤100 chars), bio (≤1000 chars), location (≤80 chars), availability (1–40 hrs/week), and validated URLs are enforced server-side.
  - Avatar upload accepts JPG/PNG/WebP ≤ 2 MB, crops/resizes server-side, and strips EXIF metadata.
  - Turning `open_to_collaborate` off hides the user from the people directory and prevents invitations.
  - Profile completeness score updates dynamically and suggests concrete next steps.

### US-SKL-01 · Manage curated skills with proficiency (P0)
**As a** Member (Aarav), **I want** to select skills from a curated catalog with proficiency and years of experience, **so that** project owners can assess my capabilities accurately.
- **Acceptance Criteria:**
  - Autocomplete queries curated skills (and aliases) to avoid duplicates.
  - Each skill stores proficiency (`1`–`5`: Learning to Expert) and years of experience; maximum 30 skills per user.
  - Users can submit a "Suggest a skill" request if a needed skill is missing from the catalog.

### US-PRT-01 · Manage portfolio items (P0, Images P1)
**As a** Member (Meera), **I want** to add, edit, reorder, and delete portfolio items, **so that** project owners can inspect my real work.
- **Acceptance Criteria:**
  - Users can store up to 12 portfolio items with required title, description (≤500 chars), project/repository URLs, skill tags, and manual display order.
  - Completed CreatorConnect projects offer a pre-filled "Add to portfolio" action linking back to the platform project.
  - Uploading up to 4 images per portfolio item (P1) follows safe image validation and resizing rules.

### US-PUB-01 · View public profile (P0)
**As a** Visitor or Member, **I want** to view a user's shareable public profile at `/u/:username`, **so that** I can evaluate their skills, projects, and reviews.
- **Acceptance Criteria:**
  - Displays avatar, name, headline, location, availability badge, open-to-collaborate pill, links, skills grouped by category, portfolio grid, owned/contributed projects, member-since date, and (once P1 Reviews exist) reviews/average rating.
  - Email address is never exposed publicly; logged-out visitors see a limited public view.

---

## 3. Projects & Roles (`PRJ`)

### US-PRJ-01 · Create and autosave project draft (P0)
**As a** Project Owner (Rohan), **I want** to draft a project in a step-by-step wizard with autosave, **so that** I never lose progress while defining my idea and roles.
- **Acceptance Criteria:**
  - Covers Basics (title 5–100 chars, summary 20–200 chars, category, stage), Details (markdown ≤ 8000 chars, ≤ 10 tags, cover image), Roles (1–8 roles, each with title, description, slots ≥ 1, experience level, required & nice-to-have skills), Logistics (remote/location, weekly hours, expected duration, repo/website links), and Review.
  - Drafts are saved automatically and visible only to the owner; non-owners receive `404`.

### US-PRJ-02 · Publish project with readiness checks (P0)
**As a** Project Owner (Rohan), **I want** to publish my project once it is complete, **so that** collaborators can discover and apply to it.
- **Acceptance Criteria:**
  - Server rejects publishing (`422`/`409`) if the account email is unverified, description is missing/below minimum length (100 chars), there are zero roles, or zero required skills across roles.
  - Publishing generates a unique slug, transitions status `draft` → `open`, records `published_at`, and guarantees the owner's membership record exists.

### US-PRJ-03 · Edit published project and roles safely (P0)
**As a** Project Owner (Rohan), **I want** to update project details and adjust roles while preserving team integrity, **so that** active recruiting remains accurate.
- **Acceptance Criteria:**
  - Role slots can increase freely, but cannot decrease below `filled_count`.
  - A role with accepted members cannot be deleted (must be closed instead); deleting a role with only pending applications auto-rejects those applications with a system note and notifies applicants.
  - Material edits (title or roles) notify existing pending applicants.

### US-PRJ-04 · Manage project status lifecycle (P0)
**As a** Project Owner (Rohan), **I want** to transition my project through `open`, `in_progress`, `completed`, `archived`, or back to `draft` (if no members), **so that** project status always reflects reality.
- **Acceptance Criteria:**
  - Only valid transitions in the Project state machine succeed; invalid transitions return `409 Conflict`.
  - Unpublishing (`open` → `draft`) is blocked if any non-owner member has been accepted.
  - Marking `completed` requires confirmation, triggers review and portfolio prompts for all members, and makes workspace tasks read-only (while discussions stay open for 30 days).
  - Archiving cancels pending applications and notifies applicants.

### US-PRJ-05 · View project detail page (P0)
**As a** Visitor or Contributor (Aarav / Meera), **I want** to inspect full project details and open roles, **so that** I can decide whether to bookmark or apply.
- **Acceptance Criteria:**
  - Shows sanitized markdown description, owner summary, team member avatars, tags, logistics, and per-role slot progress (`filled` / `slots`), skills, and contextual **Apply** button.
  - **Apply** button is disabled with an accurate reason if logged out, unverified, project owner, already applied, previously rejected, already a member, or role is full/closed.
  - Viewing a published project records a deduplicated view interaction event (per user/day).

---

## 4. Discovery, Search, Bookmarks & People Directory (`DSC`)

### US-DSC-01 · Search, filter, and sort projects (P0)
**As a** Contributor (Aarav / Meera), **I want** to search and filter published projects quickly without AI, **so that** I find relevant roles matching my skills and schedule.
- **Acceptance Criteria:**
  - Full-text search matches across title, summary, description, tags, and role titles.
  - Filters support skills (multi-select any/all), category, stage, role experience level, remote/location, weekly commitment range, open-roles-only toggle (default on), and posted timeframe (`24h`/`7d`/`30d`), all synced to URL query parameters.
  - Sorting supports newest, relevance (with query), most bookmarked, and rule-based skill overlap count with current user's skills.
  - Pagination returns deterministic ordering with `items`, `total`, `page`, and `page_size` (max 50).

### US-DSC-02 · Bookmark projects (P0)
**As a** Member, **I want** to save and unsave interesting projects, **so that** I can revisit and apply later.
- **Acceptance Criteria:**
  - Toggle works optimistically from project cards and detail pages; duplicate bookmarks are prevented at the DB level.
  - `/saved` lists the user's bookmarked projects with loading, empty, and error states.
  - Bookmark counts are not publicly exposed in MVP.

### US-DSC-03 · Rule-based logged-in dashboard (P0)
**As a** Member, **I want** a personalized home dashboard driven by simple rules, **so that** I see relevant projects and pending actions immediately.
- **Acceptance Criteria:**
  - Displays profile completeness prompt, "Continue" items (drafts, tasks due, pending apps), rule-based suggested projects (ranked by skill overlap, excluding own/applied), trending projects, recently posted projects, and pending owner review counts.
  - Every dashboard section has an explicit empty state.

### US-DSC-04 · Browse people directory (P1)
**As a** Project Owner (Rohan), **I want** to search contributors who are open to collaborate, **so that** I can evaluate and invite potential teammates.
- **Acceptance Criteria:**
  - Searchable/filterable by name, skills, location, experience level, and availability.
  - Only users with `open_to_collaborate = true` appear.

---

## 5. Applications, Invitations & Team Formation (`APP`, `INV`, `TEM`)

### US-APP-01 · Apply to a project role (P0)
**As a** verified Member (Aarav / Meera), **I want** to apply to an open role with a message and optional portfolio link, **so that** the owner considers me for the team.
- **Acceptance Criteria:**
  - Server verifies eligibility: logged in, email verified, project is `open`, role is open and has free slots, applicant is not owner, not already a member, has no active application for the role, and was not previously rejected for the role.
  - Form shows a rule-based skill-match comparison (matched vs. missing required/nice-to-have skills).
  - Message requires 50–1000 chars; submitting creates a `pending` application (or transitions an earlier `withdrawn` record back to `pending`) and notifies the owner.

### US-APP-02 · Track and withdraw own applications (P0)
**As an** Applicant (Aarav), **I want** to view my applications by status and withdraw pending ones, **so that** I manage my commitments cleanly.
- **Acceptance Criteria:**
  - Tabs filter by `pending`, `accepted`, `rejected`, `withdrawn`.
  - Withdrawing is allowed only from `pending`, transitions to `withdrawn`, and notifies the owner.
  - Accepted applications display a direct "Go to workspace" link.

### US-APP-03 · Review applications and accept atomically (P0)
**As a** Project Owner (Rohan), **I want** to review applicants grouped by role and accept or reject them safely, **so that** roles fill accurately without overbooking.
- **Acceptance Criteria:**
  - Owner views applicants per role with skill-match highlights and profile preview drawer.
  - Accepting executes in a single atomic database transaction with row-level lock on the role: verifies `pending`, project `open`, and `filled_count < slots`; marks `accepted`; creates `membership`; increments `filled_count` (closing the role if full); logs activity and notifies applicant and owner.
  - Concurrent accepts for the last slot guarantee exactly one succeeds and others receive `409 Conflict` ("this role is now full").
  - Rejecting (single or bulk) sets `rejected` with optional decision note and notifies the applicant.

### US-INV-01 · Invite contributors to a role (P1)
**As a** Project Owner (Rohan), **I want** to invite an open-to-collaborate user to an open role, **so that** I can recruit great fits directly.
- **Acceptance Criteria:**
  - Server checks invitee is `open_to_collaborate`, not already a member or active applicant for that role, and role has a free slot.
  - Invitee receives notification and email, and can accept (using the same atomic slot-locking logic) or decline; owner can cancel pending invitations; unresponded invitations expire automatically after 14 days.

### US-TEM-01 · Manage team members, leave, and transfer ownership (P0, Transfer P1)
**As a** Project Owner or Member, **I want** to view the team, remove members (owner), leave a project (member), or transfer ownership (owner, P1), **so that** team roster changes are handled cleanly.
- **Acceptance Criteria:**
  - Owner removing a member requires a reason, notifies the removed member, unassigns their open tasks, and decrements `filled_count` (reopening the role if it had become full).
  - Non-owner members can leave; owners cannot leave without transferring ownership (P1) or archiving the project.
  - Ownership transfer (P1) requires password confirmation, swaps owner flag cleanly, and writes an audit log entry.

---

## 6. Team Workspace & Collaboration (`WKS`, `ACT`, `ATT`)

### US-WKS-01 · Enforce strict workspace privacy (P0)
**As a** Team Member or Owner, **I want** the workspace to be strictly private to accepted team members, **so that** internal plans and tasks never leak.
- **Acceptance Criteria:**
  - Every workspace endpoint (overview, tasks, milestones, discussions, team, settings, activity) returns `404` (or `403` per endpoint rule, hiding existence of private resources with `404`) for non-members and previously removed members.

### US-WKS-02 · View workspace overview (P0)
**As a** Team Member, **I want** a project overview showing progress, upcoming milestone, my assigned tasks, pinned announcements, and links, **so that** I know what needs attention.
- **Acceptance Criteria:**
  - Displays done-tasks progress ratio, upcoming milestone, viewer's tasks, pinned announcement (if any), team avatars, and quick task creation.

### US-WKS-03 · Manage tasks on Kanban board & list view (P0)
**As a** Team Member, **I want** to create, edit, filter, assign, comment on, and move tasks across columns, **so that** our team tracks daily work clearly.
- **Acceptance Criteria:**
  - Columns: `todo`, `in_progress`, `review`, `done`; movement allowed in any direction with persistent decimal positioning.
  - Drag-and-drop updates optimistically with rollback on failure; keyboard-accessible move menu and sortable list view are also available.
  - Assignees must be current project members; assigning notifies the assignee; moving to `done` sets `completed_at`.
  - Only the task creator, assignee, or project owner can delete a task.

### US-WKS-04 · Track milestones (P0)
**As a** Team Member, **I want** to create, reorder, and complete milestones linked to tasks, **so that** we hit key project checkpoints.
- **Acceptance Criteria:**
  - Shows milestone due date, overdue state, and progress (`done` linked tasks / total linked tasks).
  - Completing all tasks in a milestone prompts/suggests marking the milestone done.

### US-WKS-05 · Run discussions and owner announcements (P0, Announcements P1)
**As a** Team Member or Owner, **I want** asynchronous threaded discussions and owner announcements, **so that** decisions are documented without needing live chat.
- **Acceptance Criteria:**
  - Threads support sanitized markdown, comments, unread status per user, and pinning.
  - Only the project owner can post an Announcement (P1), which notifies all team members.
  - Members can edit/delete their own posts; owners can delete any post in the project.

### US-ACT-01 · View project activity feed (P1)
**As a** Team Member, **I want** an automatic feed of key project events, **so that** I stay caught up on changes asynchronously.
- **Acceptance Criteria:**
  - Records member join/leave/removal, task create/move/completion, milestone create/completion, discussion posts, and project status changes with readable summaries.

### US-ATT-01 · Upload task and discussion attachments (P2)
**As a** Team Member, **I want** to attach size- and type-validated files to tasks and discussions, **so that** specs and assets live beside the work.
- **Acceptance Criteria:**
  - Allow-listed MIME types, verified file content, and size caps enforced server-side; accessible only to project members.

---

## 7. Notifications & Email (`NTF`)

### US-NTF-01 · Receive and manage in-app notifications (P0)
**As a** Member, **I want** an in-app notification bell and full notifications page, **so that** I never miss applications, invitations, task assignments, or completions.
- **Acceptance Criteria:**
  - Unread badge updates via periodic polling (30–60s and window focus); popover shows recent items with "mark all read" and direct links.
  - Full `/notifications` page supports All/Unread filtering, pagination, and single-item mark-read.

### US-NTF-02 · Transactional emails, scheduled reminders, and preferences (P1)
**As a** Member, **I want** reliable emails for high-signal events and granular notification preferences, **so that** I stay informed without spam.
- **Acceptance Criteria:**
  - Emails are sent asynchronously via job runner with retries; security emails always send; non-security emails respect user per-event preferences and include an unsubscribe link.
  - Scheduled jobs handle due-soon reminders, daily digests, invitation expiration (14 days), and token/old-notification cleanup idempotently.

---

## 8. Reviews, Moderation, Admin, Analytics & Legal (`REV`, `MOD`, `ADM`, `ANL`, `LGL`)

### US-REV-01 · Peer reviews after project completion (P1)
**As a** Team Member, **I want** to rate and review teammates after a project finishes, **so that** good collaborators build verified reputation.
- **Acceptance Criteria:**
  - Available only when project status is `completed` (within 30-day window); both reviewer and reviewee must be members of that project; self-review is blocked; max 1 review per `(project, reviewer, reviewee)`.
  - Rating is integer `1`–`5`, comment ≤ 500 chars; average rating displays on public profile only once the user has ≥ 3 reviews.

### US-MOD-01 · Report abusive content or users (P1)
**As a** Member, **I want** to report spam, harassment, impersonation, or inappropriate content, **so that** the community stays safe.
- **Acceptance Criteria:**
  - Supports reporting users, projects, discussions, comments, and reviews with reason + details.
  - Maximum one open report per `(reporter, target)`; reporter receives confirmation and outcome notification.

### US-ADM-01 · Admin moderation, catalog & platform overview (P1)
**As a** Platform Admin, **I want** an admin portal for moderation, skills management, user/project oversight, and audit logs, **so that** I keep the platform healthy.
- **Acceptance Criteria:**
  - All `/admin/*` endpoints strictly require `role == admin` (`403` for members); admin accounts cannot be created via public API.
  - Admin can dismiss reports, warn users, hide content, deactivate projects, or deactivate users (revoking sessions); every action records an append-only audit log with reason.
  - Admin can add, rename, merge, deactivate skills, and resolve user skill suggestions, plus view aggregate counts and weekly trend charts.

### US-ANL-01 · Silent interaction event logging (P0 silent)
**As a** Platform Maintainer, **I want** key user interactions logged silently off the critical request path, **so that** Phase 18 ML ranking can be evaluated and trained later without schema rewrites.
- **Acceptance Criteria:**
  - Records `project_view`, `search`, `bookmark`, `application_submit`, `profile_view`, and suggestion clicks asynchronously with optional `user_id` and structured metadata.
  - Failures in logging never break or slow down primary user requests; documented in Privacy Policy.

### US-LGL-01 · Legal pages, cookie notice, and SEO metadata (P1)
**As a** Visitor, **I want** clear Terms, Privacy Policy, Cookie notice, and shareable page previews, **so that** I understand my rights and shared links look professional.
- **Acceptance Criteria:**
  - `/terms`, `/privacy`, `/about`, `/contact` exist with plain-language policies (including data retention, deletion/anonymization, and interaction logging notice).
  - Public routes set unique titles/descriptions, social preview meta tags, `robots.txt`, and `sitemap.xml` (never indexing private workspaces).
