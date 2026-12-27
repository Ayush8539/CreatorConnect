# Phase 14 — Testing Strategy & Verification Matrix

This document summarizes the automated testing pyramid across CreatorConnect, verified coverage, and end-to-end QA checklist.

## 1. Test Pyramid Summary

| Layer | Tooling | Location | Scope |
|---|---|---|---|
| Backend Unit & API | Pytest + FastAPI `TestClient` | `backend/tests/` | Config, health/observability, auth/JWT/Argon2id/CSRF, profiles/skills/portfolio, projects/roles, discovery/bookmarks/dashboard, applications/invitations/teams, workspace privacy/Kanban/milestones/discussions, notifications/email, reviews/reports/admin |
| Backend Authz Matrix | Pytest parametrized matrix | `backend/tests/test_phase14_authz_matrix.py` | Verifies 24 protected endpoints return `401` + standard error envelope for anonymous callers, plus CSRF cross-origin rejection (`403`) |
| Backend Concurrency | Pytest + `ThreadPoolExecutor` | `backend/tests/test_applications_invitations_team.py` | Single-winner atomic accept on 1-slot roles and duplicate-apply race prevention (stress-tested 20× consecutively) |
| Frontend Unit & Component | Vitest + React Testing Library | `frontend/src/**/*.test.{ts,tsx}` | API client & friendly error mapping, contrast tokens (WCAG AA), design-system components, auth flows, profile/skills, project wizard, discovery/bookmarks/dashboard, recruitment/teams, workspace, notifications, admin, Phase 12 static pages & `Ctrl+K` |
| Accessibility | `axe-core` automated checks | `LandingPage.test.tsx`, `DesignSystemPage.test.tsx` | Zero serious/critical violations on core surfaces |

## 2. Verification Commands

### Backend
```bash
cd backend
ruff check .
ruff format --check .
mypy app tests
pytest --cov=app --cov-report=term-missing
```

### Frontend
```bash
cd frontend
npm run lint
npm run typecheck
npx vitest run
npm run build
```

## 3. Golden-Path E2E Checklist (Playwright / Manual QA)

1. **Full Collaboration Flow:**
   - User A registers → completes onboarding → creates & publishes a project with 2 open roles.
   - User B registers → completes onboarding → finds the project in `/projects` → applies to a role.
   - User A accepts User B → role slot fills atomically (`1/1`) and workspace unlocks.
   - Both create/move Kanban tasks, add a milestone, and post a discussion thread with `@mention`.
   - Notifications appear in the bell popover & `/notifications` for both users.
   - User A completes the project; both submit peer reviews.
2. **Access Control:** User C cannot open `/workspace/:projectId` directly (`404`).
3. **Capacity Contention:** Second accept on a filled 1-slot role returns `409` with a clear UI message.
4. **Auth Lifecycle:** Register, verify email (Mailpit in dev), sign out, sign in, forgot/reset password, silent refresh recovery.
5. **Responsive Mobile Check:** Browse `/projects` → `/projects/:slug` → apply modal at `390×844` viewport.

## 4. Known Test Environment Note

- `backend/tests/test_database_schema.py` contains 3 live PostgreSQL tests (`test_live_*`) that upgrade/seed/reset `DATABASE_URL` directly; skip running destructive live reset tests against a manually curated dev database unless pointed at a dedicated test database.
