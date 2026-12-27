# Phase 15 — Security Checklist & Threat Model

## 1. Core Assets & Actors

- **Assets:** User accounts & Argon2id hashes, active refresh-token families, private project workspaces (tasks, milestones, discussions), private email addresses, uploaded media.
- **Actors:** Anonymous internet user, authenticated non-member, accepted team member, project owner, malicious/compromised account, moderator/admin.

## 2. Top 10 Threats, Mitigations & Verification

| # | Threat | Mitigation | Verified By |
|---|---|---|---|
| 1 | Credential stuffing / weak passwords | Argon2id hashing, password policy (10+ chars, letter + digit), login rate limiting + lockout | `test_auth_and_permissions.py` |
| 2 | Stolen refresh token replay | Short-lived access tokens + rotating refresh tokens with family reuse revocation | `test_auth_and_permissions.py` |
| 3 | Cross-Site Request Forgery (CSRF) | `SameSite` cookies + `CSRFProtectionMiddleware` strict `Origin`/`Referer` + JSON content-type checks | `test_auth_and_permissions.py`, `test_phase14_authz_matrix.py` |
| 4 | Stored XSS via project descriptions/comments | React escaping + `SafeMarkdown` pure-AST renderer (zero `dangerouslySetInnerHTML`, `http:`/`https:` URL allow-list) | Code scan (`0` unsafe DOM APIs), `test_projects_and_roles.py` |
| 5 | Broken object-level auth / IDOR on workspaces | Server-side membership & ownership checks on every route; non-members/removed members blocked (`404`/`403`) | `test_workspace.py`, `test_phase14_authz_matrix.py` |
| 6 | Role slot overbooking race condition | Row-level atomic capacity check inside transaction | `test_applications_invitations_team.py` (20/20 passed) |
| 7 | Privilege escalation to admin | No public admin signup endpoint; all `/admin/*` endpoints require staff role + audit logs | `test_reviews_reports_admin.py`, `test_phase14_authz_matrix.py` |
| 8 | Malicious file uploads | MIME allow-list, size caps, Pillow re-encode & EXIF stripping, randomized filenames | `test_profiles_skills_portfolio.py` |
| 9 | Clickjacking, MIME sniffing, data leaks | `SecurityHeadersMiddleware` (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, API `CSP`, prod `HSTS`) | `test_phase15_security.py` |
| 10 | Stack trace / secret leakage | Global standardized error envelope with `request_id`; `.env` gitignored; production config validator refuses weak defaults | `test_health_and_observability.py`, `test_config.py` |

## 3. Privacy Summary

- Emails are never exposed publicly in `/people` or `/u/:username`.
- Strictly necessary HTTP-only session cookies only (no third-party ad trackers).
- Account deletion schedules anonymization after cooling-off while preserving team history integrity.
- Plain-language `/terms` and `/privacy` pages live and linked from footer.
