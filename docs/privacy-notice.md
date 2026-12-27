# CreatorConnect Privacy Notice — Behavioral & Discovery Logging (Phase 7)

Last updated: December 2026

This document summarizes the minimal interaction telemetry recorded by CreatorConnect to keep product discovery fast, measure aggregate funnel health, and power future non-sensitive recommendations (Phase 18). This notice is surfaced to users and mirrored onto the public legal pages in Phase 15.

## What We Collect

1. **Account & Public Profile Data:** Your email address is **never** displayed publicly. Your public profile (`/u/:username`) exposes only fields you choose to save (display name, username, headline, bio, skills, portfolio items, links, availability). Logged-out visitors receive a limited preview with external profile links withheld.
2. **Bookmarks:** Project bookmarks saved from discovery cards or project detail pages are private to your account in MVP; aggregate bookmark counts per project are not exposed publicly.
3. **Silent Interaction Events (`interaction_events`):**
   - Recorded asynchronously via the background job runner (`app/jobs/runner.py`) so logging never blocks or slows user requests.
   - Events recorded:
     - `project_view` — project ID viewed, nullable authenticated `user_id`, deduplicated daily per user/visitor key (`view_date`).
     - `profile_view` — creator user ID viewed, nullable authenticated `user_id`, deduplicated daily per user/visitor key.
     - `search` — non-identifying search metadata (`q` keyword, active filter keys, `sort`, and `result_count`).
     - `bookmark` — `project_id`, `user_id`, and action (`add` or `remove`).
     - `suggestion_click` / `suggestion_dismiss` — clicked or dismissed project card ID and source surface (`dashboard`, `discovery`) for signed-in users.
     - `application_submit` — role/project ID on role application submission (Phase 8).

## How Long Data Is Kept & Deletion

- When you delete your account (`Settings -> Security`), your personal account fields are scrubbed and interaction events retain no personally identifying email or credentials (`user_id` is set to `NULL` via `ON DELETE SET NULL`).
- Logged-out visitors never have cookies synced to recommendation profiles beyond the security `access_token` / `refresh_token` cookies used strictly for authentication.
