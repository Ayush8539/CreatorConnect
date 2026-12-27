# CreatorConnect — Architecture Overview

## 1. System Topology

CreatorConnect is built as a **modular monolith** backed by PostgreSQL and served behind a single same-origin boundary (`/api/v1` proxied from the frontend origin in development and production).

```mermaid
flowchart LR
    B["Browser (React + TypeScript SPA)"] -- "Same-origin /api/v1/*" --> P["Dev Proxy (Vite) / Prod Edge Rewrite"]
    P --> F["FastAPI Modular Monolith"]
    F --> D["PostgreSQL 16"]
```

---

## 2. Backend Layering Rules (`backend/app/`)

Every backend module strictly follows:

`routers` → `services` → `models` / `core`

| Layer | Directory | Responsibility |
|---|---|---|
| **HTTP Interface** | `app/routers/` | Request parsing, response status/models, dependency injection; zero business rules or raw SQL |
| **Contracts** | `app/schemas/` | Pydantic v2 request and response schemas using `snake_case` |
| **Business Rules** | `app/services/` | Domain logic, state-machine checks, transaction boundaries, and authorization helpers |
| **Persistence** | `app/models/` | SQLAlchemy 2 ORM models and database-level constraints (`alembic/` manages migrations) |
| **Core Infrastructure** | `app/core/` | Environment validation (`config.py`), DB engine/sessions (`database.py`), JSON logging (`logging.py`), request ID middleware (`middleware.py`), standardized errors (`errors.py`) |
| **Background Work** | `app/jobs/` | Asynchronous/scheduled jobs (added in later phases) |
| **Scripts** | `app/scripts/` | Local seeding and CLI utilities (added in Phase 3+) |

---

## 3. Frontend Feature Organization (`frontend/src/`)

- **`features/`** (`auth`, `profile`, `projects`, `applications`, `workspace`, `notifications`, `admin`): each feature owns its pages, components, API hooks, and local types.
- **`shared/`**: reusable UI components (`components/`), shared layouts (`layouts/`), API transport + query/UI stores (`lib/`), shared hooks (`hooks/`), and design styles (`styles/`).

---

## 4. Observability & Error Handling

- Every request receives or propagates a validated `X-Request-ID` header.
- Logs are emitted as structured JSON lines carrying `timestamp`, `level`, `logger`, `message`, `request_id`, and `user_id`.
- Health probes live at `GET /api/v1/health/live` (process liveness) and `GET /api/v1/health/ready` (PostgreSQL connectivity check).
- Every HTTP/domain/validation/internal error uses the Phase 0 error envelope (`error.code`, `error.message`, optional `error.details`, `error.request_id`) without exposing stack traces.
