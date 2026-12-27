# CreatorConnect — State Machines (Phase 0)

All invalid state transitions across these workflows must be rejected on the server with **`409 Conflict`**.

---

## 1. Application Status (`P0`)

**States:** `pending`, `accepted` (final), `rejected` (final), `withdrawn`

```mermaid
stateDiagram-v2
    [*] --> pending : "Applicant submits (verified, eligible)"
    pending --> accepted : "Owner accepts (atomic slot available)"
    pending --> rejected : "Owner rejects or system auto-rejects"
    pending --> withdrawn : "Applicant withdraws"
    withdrawn --> pending : "Applicant re-applies (reuses record)"
    accepted --> [*]
    rejected --> [*]
```

| From | To | Actor / Trigger | Guards & Business Rules | Side Effects |
|---|---|---|---|---|
| *(none)* | `pending` | Verified Member applies | Not owner, not member, project `open`, role open & `filled_count < slots`, no existing record | Notifies project owner |
| `pending` | `accepted` | Project Owner | Atomic row lock on role; project `open`; `filled_count < slots` | Creates `Membership`, increments `filled_count` (closes role if full), logs activity, notifies applicant & owner |
| `pending` | `rejected` | Project Owner or System | Role closed/deleted or project archived triggers system auto-reject | Records `decided_by`/`decided_at`/`decision_note`, notifies applicant; applicant **cannot** re-apply to this role |
| `pending` | `withdrawn` | Applicant | Only from `pending` | Notifies owner |
| `withdrawn` | `pending` | Applicant re-applies | Same eligibility checks as new application; **reuses the same database record** | Updates message & timestamps, notifies owner |

---

## 2. Project Status (`P0`)

**States:** `draft`, `open`, `in_progress`, `completed` (final), `archived`

```mermaid
stateDiagram-v2
    [*] --> draft : "Owner starts wizard"
    draft --> open : "Owner publishes"
    open --> draft : "Owner unpublishes (if 0 non-owner members)"
    open --> in_progress : "Owner starts work"
    in_progress --> completed : "Owner marks complete"
    open --> archived : "Owner archives"
    in_progress --> archived : "Owner archives"
    archived --> open : "Owner reopens"
    completed --> [*]
```

| From | To | Actor / Trigger | Guards & Business Rules | Side Effects |
|---|---|---|---|---|
| *(none)* | `draft` | Verified/Logged-in Member | Hidden from public discovery (`404` for non-owners) | Creates owner `Membership` (`is_owner = true`) |
| `draft` | `open` | Project Owner | Email verified; ≥ 1 role; description non-empty (≥ 100 chars); ≥ 1 required skill across roles | Generates unique slug, sets `published_at`, visible in public discovery |
| `open` | `draft` | Project Owner | Allowed only if **no non-owner accepted members** exist | Removed from public discovery |
| `open` | `in_progress` | Project Owner | Active project | Optionally closes recruiting; logs activity |
| `in_progress` | `completed` | Project Owner | Requires explicit confirmation listing open tasks | Sets `completed_at`; workspace tasks become read-only (discussions open 30d); notifies members with review & portfolio prompts |
| `open` / `in_progress` | `archived` | Project Owner | Project not `completed` | Hidden from public discovery; pending applications cancelled and applicants notified |
| `archived` | `open` | Project Owner | Restored by owner | Returns to public discovery as `open` |

> **Final state:** `completed` cannot transition to any other state. Any transition outside this table returns `409 Conflict`.

---

## 3. Invitation Status (`P1`)

**States:** `pending`, `accepted` (final), `declined` (final), `cancelled` (final), `expired` (final)

```mermaid
stateDiagram-v2
    [*] --> pending : "Owner invites user to open role"
    pending --> accepted : "Invitee accepts (atomic slot check)"
    pending --> declined : "Invitee declines"
    pending --> cancelled : "Owner cancels"
    pending --> expired : "14 days elapsed (scheduled job)"
    accepted --> [*]
    declined --> [*]
    cancelled --> [*]
    expired --> [*]
```

| From | To | Actor / Trigger | Guards & Business Rules | Side Effects |
|---|---|---|---|---|
| *(none)* | `pending` | Project Owner | Invitee has `open_to_collaborate = true`, not already a member or active applicant for the role, role has free slot | Notifies invitee (in-app + email); sets `expires_at` = +14 days |
| `pending` | `accepted` | Invitee | Same atomic row-lock transaction as Application accept; project `open`; slot free | Creates `Membership`, increments `filled_count`, notifies owner |
| `pending` | `declined` | Invitee | Still `pending` and not expired | Records `responded_at`, notifies owner |
| `pending` | `cancelled` | Project Owner | Still `pending` | Invalidates invitation |
| `pending` | `expired` | System Scheduler | `now > expires_at` (14 days) | Idempotent status update |

---

## 4. Task Status Columns (`P0`)

**States:** `todo`, `in_progress`, `review`, `done`

```mermaid
stateDiagram-v2
    [*] --> todo : "Member creates task"
    todo --> in_progress
    in_progress --> todo
    in_progress --> review
    review --> in_progress
    review --> done
    done --> review
    todo --> review
    review --> todo
    todo --> done
    done --> todo
    in_progress --> done
    done --> in_progress
```

- **Transition policy:** Moving in **any direction** between `todo`, `in_progress`, `review`, and `done` is allowed for current project members while the project is not `completed`.
- **Guards:** Non-members and removed members receive `404`. Completed projects render tasks read-only (`409` on mutation).
- **Side effects:** Moving into `done` sets `completed_at`; moving out of `done` clears `completed_at`. Column ordering uses sortable decimal positions (`position`) so moves persist cleanly; activity feed records task transitions.
