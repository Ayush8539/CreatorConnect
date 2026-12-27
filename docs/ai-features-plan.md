# CreatorConnect — Planned AI Features (Gemini / OpenAI)

**Status:** Saved & planned (not yet implemented).  
**Provider strategy:** Single backend abstraction (`backend/app/services/ai_service.py`) supporting `AI_PROVIDER=gemini | openai | none` (e.g., `gemini-2.5-flash`), strict Pydantic JSON output validation, per-user rate limiting, and graceful fallback when AI is unavailable.

---

## 1. AI Resume → Full Onboarding Autofill

**Where:** `/onboarding` (and optional re-run in `/settings/profile`)

- **User flow:** User uploads a Resume PDF (or pastes resume text).
- **Backend extraction:** Parse text from PDF, send to Gemini/OpenAI with strict JSON schema.
- **Auto-filled fields (always user-reviewed before saving):**
  - Headline & short human bio
  - Experience level (`beginner` | `intermediate` | `advanced`)
  - Skills matched strictly against the existing `skills` catalog (with estimated proficiency `1–5`)
  - External links (`github`, `linkedin`, `website`, etc.)
  - Portfolio items (title, description, tech tags, URLs if present)
- **Safety rules:** Never overwrite fields the user already locked without confirmation; clearly mark AI-suggested values so users verify them.

---

## 2. AI Project Details Autofill

**Where:** `/projects/new` (5-step Project Wizard)

- **User flow:** User enters a short 2–3 line project idea (e.g., *"College hostel laundry booking app, 4-week MVP"*).
- **Backend generation:** Structured JSON mapped to CreatorConnect's real enums and skill catalog.
- **Auto-filled fields (always editable before saving/publishing):**
  - Title, one-line summary, structured Markdown description
  - Category, project stage, expected duration, weekly commitment hours
  - Open roles with slot counts, experience level, and required/nice-to-have skills (strictly mapped to existing skill catalog)
  - Optional starter milestones & initial tasks
- **Safety rules:** Draft only — user explicitly reviews and publishes. Never hallucinate fake skill slugs.

---

## 3. AI Mock Role Interview (Before Applying)

**Where:** Role card / Apply flow on `/projects/:slug` (optional step before submitting an application)

- **User flow:**
  1. Applicant clicks **"Practice 3-min Q&A"** on an open role.
  2. Backend generates **3 realistic, role-specific scenario questions** grounded in the project brief + that role's exact required skills (e.g., `React`, `PostgreSQL`, `Figma`).
  3. Applicant answers in short text responses (no voice/camera required for v1).
  4. AI evaluates each answer with:
     - Per-question score & brief practical feedback
     - Overall readiness summary (**strengths** + **gaps / what to brush up on**)
  5. **Optional attach:** Applicant chooses whether to attach the concise readiness card to their application for the project owner to review alongside their skills & portfolio.
- **Safety rules:**
  - Strictly optional — applicants can always apply directly without taking the mock interview.
  - Owners only see the summary if the applicant explicitly opts in.
  - Persist results linked to the application/draft so evaluations are grounded and reproducible.
  - Rate-limit sessions per user/role to control API costs.

---

## Suggested Build Order

1. **AI Service Layer** (`backend/app/services/ai_service.py` + env config `AI_PROVIDER`, `GEMINI_API_KEY`, `OPENAI_API_KEY`)
2. **#2 AI Project Details Autofill** (fastest high-impact demo win)
3. **#1 AI Resume → Onboarding Autofill** (huge onboarding UX upgrade)
4. **#3 AI Mock Role Interview** (signature differentiator)
