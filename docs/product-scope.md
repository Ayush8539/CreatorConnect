# CreatorConnect — Product Definition & Scope (Phase 0)

> **Status:** Phase 0 deliverable — written, testable scope. No application code or ML features are included here.  
> **Product Name:** CreatorConnect

## 1. Vision

CreatorConnect is a free platform where people with project ideas find collaborators, and where students, developers, designers, and creators find real projects to join. Teams coordinate work inside the platform, and finished work becomes portfolio evidence on each member's profile.

---

## 2. Personas

| Persona | Situation | Needs & Goals |
|---|---|---|
| **Aarav, 3rd-year CS student** | Has technical skills, lacks real-project experience, wants portfolio material | Find projects matching his skills, apply easily, collaborate in a real team, and showcase completed contributions on his profile |
| **Meera, freelance UI designer** | Wants to build her portfolio with shipped products | Discover design roles, showcase portfolio work, toggle availability, and be discoverable by project owners |
| **Rohan, final-year student with an app idea** | Has a product idea but needs a multidisciplinary team | Post a project, define specific roles with skill requirements, evaluate applicants, and run team execution |
| **Platform Admin** | Keeps the community trustworthy and safe | Review user/project reports, deactivate abusive accounts or content, curate the skills catalog, and monitor platform health stats |

---

## 3. User Roles and Permissions

Accounts have only **two account types**: `member` (everyone) and `admin`. A `member` can simultaneously act as a project owner on one project and a contributor on another; permissions depend on the **resource context**.

| Context | Actor | Permitted Actions |
|---|---|---|
| **Public (logged out)** | Visitor | View landing page, browse public project listings (`open`, `in_progress`, `completed`), view limited public profiles, register, log in |
| **Own account** | Member | Edit own profile, manage own skills and portfolio, bookmark projects, apply to roles, withdraw applications, view own applications, change password/email, delete account |
| **Project** | Owner | Edit project, manage roles, publish/unpublish, review applications (accept/reject), invite users (P1), remove members, change project status, archive/delete, transfer ownership (P1) |
| **Project** | Member (accepted contributor) | Access project workspace, create/update/move tasks, manage milestones, post discussions and comments, view team, leave project |
| **Project** | Non-member | **No access** to any workspace data (`403`/`404` on every workspace endpoint; private/draft project existence is hidden with `404`) |
| **Platform** | Admin | Review/resolve reports, deactivate users and projects, manage the curated skills catalog, view platform statistics and audit logs |

**Security Principle:** Authorization is always enforced on the server. Hiding a button or route in the UI is never treated as a security boundary.

---

## 4. Global Business Rules

1. **Unique Identity & Reserved Usernames:** Email is unique (case-insensitive). Username is unique, 3–30 characters, lowercase letters/digits/underscore/hyphen only, and cannot be a reserved word (e.g., `admin`, `api`, `settings`, `projects`, `login`, `register`, `dashboard`, `workspace`, `notifications`, `people`, `saved`, `applications`, `invitations`, `my-projects`, `onboarding`, `terms`, `privacy`, `about`, `contact`).
2. **Self-Application Prohibition:** A user cannot apply to a role on their own project.
3. **Single Application & Re-apply Rules:** At most one application record per `(user, role)`. Withdrawing sets status to `withdrawn`; re-applying after withdrawal reuses the same record (returning status to `pending`). A `rejected` applicant cannot re-apply to the same role.
4. **Strict Role Capacity:** A role can never have more accepted members than its configured `slots`, even under simultaneous owner accept actions.
5. **Publish Readiness Gate:** A project cannot be published with zero roles, an empty description (must meet minimum content rules), or zero required skills across its roles.
6. **Public Discovery Visibility:** Only published projects (`open`, `in_progress`, `completed`) appear in public discovery. `draft` (and `archived`/deleted) projects are hidden from public listings and visible only to the owner.
7. **Workspace Isolation & Existence Hiding:** Non-members cannot read any workspace data. Existence of private/draft resources is hidden using `404 Not Found` rather than `403 Forbidden`.
8. **Account Deletion & Anonymization:** Deleting an account removes personal data and anonymizes shared historical artifacts others depend on (e.g., project history, discussions, comments display `"Deleted user"`). Owners must transfer ownership or archive active projects before account deletion.
9. **Owner Exit Rule:** Owners cannot leave their own project; they must transfer ownership to another member (P1) or archive/complete the project.
10. **Notification Rule:** Every state change that affects another person creates an in-app notification (and email when enabled by event type and user preferences).

---

## 5. Non-Goals (Out of Scope for MVP)

The following are explicitly excluded from the MVP build:
- Payments, escrow, or paid contracts
- Built-in video or voice calls
- Real-time chat / WebSockets (MVP uses polling for notifications and asynchronous discussion threads)
- Native iOS or Android mobile apps
- Microservices architecture
- Kubernetes orchestration
- Organization or company account tiers
- GitHub OAuth integration
- LLM-powered features (ML recommendations are strictly deferred until Phase 18)

---

## 6. Success Measures (Define Now, Measure Later — Never Invent)

| Metric | Definition |
|---|---|
| **Activation** | % of registered users who complete their profile with ≥ 3 skills |
| **Supply** | Number of projects published per week |
| **Demand** | Average applications per open role |
| **Conversion** | % of applications accepted |
| **Collaboration** | % of active/completed projects with ≥ 1 completed task |
| **Retention** | % of users returning within 7 days of signup or last active session |

> **Integrity Rule:** Only record and report real, observed metrics once live. Never fabricate numbers.

---

## 7. Scope Sign-Off Checklist (Phase 0)

- [x] Vision, personas, and resource-based permissions documented
- [x] Global business rules (1–10) documented
- [x] Non-goals recorded
- [x] Success measure definitions established
- [ ] Business rules reviewed and agreed by stakeholder before Phase 1 starts
