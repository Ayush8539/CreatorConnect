# CreatorConnect — Prioritized Backlog (Phase 0)

Priorities match Section 0.4:
- **P0:** Must ship in MVP.
- **P1:** Ship before public launch if time allows.
- **P2:** Post-MVP enhancement.
- **Phase 18 (Deferred):** ML recommendations (not part of P0–P2).

---

## 1. P0 Backlog (Must Ship in MVP)

| ID | Module | Backlog Item | Linked Stories | Target Phase |
|---|---|---|---|---|
| `BL-01` | Accounts | Register, login, logout, refresh token rotation & reuse detection, current user | `US-ACC-01`, `US-ACC-02` | Phase 4 |
| `BL-02` | Accounts | Email verification + resend + verified gate on apply/publish | `US-ACC-03` | Phase 4 |
| `BL-03` | Accounts | Forgot/reset password, change password, change email, delete account (anonymize) | `US-ACC-04`, `US-ACC-05` | Phase 4 |
| `BL-04` | Profile | Onboarding wizard + profile fields (name, username, headline, bio, location, avatar, experience, availability, open-to-collaborate, interests, links, completeness) | `US-PRO-01`, `US-PRO-02` | Phase 5 |
| `BL-05` | Skills | Curated skills catalog, search autocomplete, user skills with proficiency (1–5) & years, skill suggestions | `US-SKL-01` | Phase 5 |
| `BL-06` | Portfolio | Portfolio items CRUD & ordering (title, description, links, tags, linked completed project) | `US-PRT-01` | Phase 5 |
| `BL-07` | Public Profile | Shareable profile by username (`/u/:username`) with privacy rules | `US-PUB-01` | Phase 5 |
| `BL-08` | Projects | Create autosaving draft, edit, publish gate, roles with skills & slots, status lifecycle, cover image, tags, links, detail page | `US-PRJ-01`–`US-PRJ-05` | Phase 6 |
| `BL-09` | Discovery | Full-text search, URL-synced filters, sorting (incl. rule-based skill overlap), pagination, bookmarks, rule-based dashboard | `US-DSC-01`–`US-DSC-03` | Phase 7 |
| `BL-10` | Applications | Apply with eligibility checks & skill-match comparison, withdraw, re-apply reuse, owner applications manager, **atomic concurrent-safe accept**, reject/bulk-reject | `US-APP-01`–`US-APP-03` | Phase 8 |
| `BL-11` | Team | Membership list, owner remove member (reason + unassign tasks + reopen slot), member leave project | `US-TEM-01` | Phase 8 |
| `BL-12` | Workspace | Strict member-only isolation (`404` non-members), Overview, Kanban + List Tasks (with drag/keyboard move & comments), Milestones, Discussions, Team list, Completion flow | `US-WKS-01`–`US-WKS-05` | Phase 9 |
| `BL-13` | Notifications | In-app notifications, unread badge (polling), mark single/all read | `US-NTF-01` | Phase 10 |
| `BL-14` | Analytics Hooks | Silent asynchronous logging of `interaction_events` (views, searches, bookmarks, apps, clicks) | `US-ANL-01` | Phase 7 |

---

## 2. P1 Backlog (Pre-Launch if Time Allows)

| ID | Module | Backlog Item | Linked Stories | Target Phase |
|---|---|---|---|---|
| `BL-15` | Accounts | Active sessions list & per-session revocation | `US-ACC-06` | Phase 4 |
| `BL-16` | Portfolio | Portfolio item image uploads (up to 4 images per item) | `US-PRT-01` | Phase 5 |
| `BL-17` | Discovery | Open-to-collaborate People Directory | `US-DSC-04` | Phase 5 / 7 |
| `BL-18` | Invitations | Owner role invitations, accept/decline, cancel, 14-day scheduled expiry | `US-INV-01` | Phase 8 |
| `BL-19` | Team | Ownership transfer with password confirmation & audit log | `US-TEM-01` | Phase 8 |
| `BL-20` | Workspace | Owner announcements & project activity feed | `US-WKS-05`, `US-ACT-01` | Phase 9 |
| `BL-21` | Notifications | Transactional emails via job runner, daily digests, user preferences & unsubscribe | `US-NTF-02` | Phase 10 |
| `BL-22` | Reviews | Post-completion peer reviews (30-day window, average shown at ≥ 3 reviews) | `US-REV-01` | Phase 11 |
| `BL-23` | Moderation & Admin | User/content reporting, moderation queue, admin dashboard stats/charts, user/project management, skills catalog CRUD, audit log viewer | `US-MOD-01`, `US-ADM-01` | Phase 11 |
| `BL-24` | Legal & SEO | Terms, Privacy, Cookie notice, About/Contact, sitemap, robots, meta/OG previews | `US-LGL-01` | Phase 12 / 17 |

---

## 3. P2 Backlog (Post-MVP)

| ID | Module | Backlog Item | Linked Stories | Target Phase |
|---|---|---|---|---|
| `BL-25` | Attachments | File attachments on tasks and discussions (MIME/content/size validated) | `US-ATT-01` | Post-MVP |

---

## 4. Cut Order (If Schedule Constrains MVP)

Per Section "Realistic schedule", features may be trimmed **only in this order**:
1. ML recommendations (Phase 18 — already separate)
2. Admin analytics charts
3. Peer reviews (`BL-22`)
4. Invitations (`BL-18`)
5. People directory (`BL-17`)
6. Attachments (`BL-25`)

**Never cut:** server-side authorization checks, concurrent-safe application acceptance, critical rule tests, and production deployment.

---

## 5. Explicitly Excluded Non-Goals (Do Not Build in MVP)

Payments or paid contracts · video calls · real-time WebSocket chat · native mobile apps · microservices · Kubernetes · organization/company accounts · GitHub OAuth · LLM features.
