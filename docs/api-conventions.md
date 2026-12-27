# CreatorConnect — API Conventions (Phase 0)

All REST endpoints follow these rules uniformly from day one.

---

## 1. Core Transport & Format Rules

- **Base path:** `/api/v1` (same-origin via proxy/rewrite in browser environments).
- **Format:** JSON only (`application/json`), with **`snake_case`** field names across all request payloads, query parameters, and response bodies. (Multipart form-data is restricted strictly to file/image upload endpoints.)
- **Timestamps:** ISO-8601 UTC strings (e.g. `2026-12-03T12:00:00Z`).
- **Identifiers:** UUIDs for primary resource IDs; readable unique `slug` or `username` where public URLs need human-readable paths.
- **Server-Side Authority:** Every write operation validates inputs and enforces authorization on the server regardless of client validation.

---

## 2. Pagination & Ordering

Every list endpoint returns a consistent paginated envelope and enforces **stable, deterministic ordering** (including a deterministic tie-breaker such as `created_at` + `id`):

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "page_size": 20
}
```

- **Max `page_size`:** `50` (requests exceeding 50 are capped or rejected via validation).

---

## 3. Standard Error Format

Every error response uses one predictable structure containing a machine code, human message, optional field-level details, and a correlation `request_id`:

```json
{
  "error": {
    "code": "validation_error",
    "message": "One or more fields failed validation.",
    "details": [
      {
        "field": "title",
        "message": "Must be between 5 and 100 characters."
      }
    ],
    "request_id": "req_01J..."
  }
}
```

- Never expose stack traces, SQL errors, or internal implementation details in error responses.

---

## 4. HTTP Status Code Contract

| Status Code | Meaning | When Used |
|---|---|---|
| `200 OK` | Success | Successful reads, updates, and state transitions returning a payload |
| `201 Created` | Resource created | Creating accounts, projects, roles, applications, tasks, milestones, discussions, reviews, reports |
| `204 No Content` | Success (empty body) | Deletes, logouts, bookmark removals, or actions with no response payload |
| `400 Bad Request` | Malformed request | Invalid JSON syntax, missing required headers, or malformed multipart payload |
| `401 Unauthorized` | Not logged in | Missing, expired, or revoked authentication session |
| `403 Forbidden` | Not allowed | Logged in, but missing required capability (e.g., unverified email trying to publish/apply, or non-admin calling admin endpoint) |
| `404 Not Found` | Not found (or hidden) | Resource does not exist **or** private/draft resource accessed by non-member/non-owner (hides resource existence per Rule 7) |
| `409 Conflict` | Conflict / invalid state | Invalid state machine transition, role slot full during accept, duplicate conflict, or constraint violation |
| `422 Unprocessable Entity` | Validation error | Schema/field rule violations (lengths, formats, URL checks, publish readiness checks) |
| `429 Too Many Requests` | Rate limited | Excessive login attempts, verification resends, content creation, or search bursts |

---

## 5. Planned Endpoint Domains & Access Tiers

Access levels: **P** Public · **U** Logged-in Member · **V** Email-Verified Member · **O** Project Owner · **M** Project Member · **A** Admin.

| Domain | Scope Summary | Access |
|---|---|---|
| **Auth** | Register, login, logout, logout-all, refresh, current user, email verify/resend, password reset/change, email change, sessions, delete account | `P` / `U` |
| **Profile, Skills & Portfolio** | My profile, avatar upload, public profile by username, username availability, curated skills search & user skills, portfolio CRUD/reorder, people directory (`P1`) | `P` / `U` |
| **Projects & Roles** | Project CRUD, publish/unpublish/start/complete/archive/restore transitions, role CRUD & required/nice-to-have skills, cover upload | `P` / `V` / `O` |
| **Discovery** | Project search/filters/sort, trending, bookmarks, rule-based logged-in dashboard | `P` / `U` |
| **Applications, Invitations & Team** | Role applications, withdraw, owner applications list & atomic accept/reject/bulk-reject, invitations (`P1`), team members, remove/leave/transfer ownership (`P1`) | `V` / `U` / `O` / `M` |
| **Workspace** | Overview, activity feed (`P1`), Kanban tasks & comments, milestones & ordering, discussions, pins, announcements (`P1`), read tracking | `M` / `O` |
| **Notifications** | List notifications, mark read / mark all read, notification preferences (`P1`) | `U` |
| **Reviews & Moderation** | Post-completion peer reviews (`P1`), submit reports (`P1`), admin stats/users/projects/reports/skills/audit (`A`, `P1`) | `M` / `P` / `U` / `A` |
| **Health** | Liveness (`/health/live`) and readiness (`/health/ready`) probes | `P` |

> **Deferred:** ML recommendation endpoints (`/recommendations/*`, `/skill-gap`) are out of scope until Phase 18.
