# CreatorConnect

CreatorConnect is a collaboration platform where creators post project ideas, define roles, form teams, and collaborate in private workspaces.

---

## Prerequisites

- **Python** 3.12+
- **Node.js** 22+ and **npm**
- **Docker** & **Docker Compose** (for local PostgreSQL)

---

## Quick Start (Clean Clone)

### 1. Configure environment variables

Copy the example environment file and adjust values if needed:

```bash
cp .env.example .env
```

> **Note:** The backend refuses to start if `DATABASE_URL` or `JWT_SECRET_KEY` is missing. Never commit `.env`.

### 2. Start PostgreSQL

```bash
docker compose up -d postgres
```

### 3. Set up and run the backend

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:
- **Windows (PowerShell):** `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux:** `source .venv/bin/activate`

Install dependencies, run migrations, and start FastAPI:

```bash
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Verify health endpoints:
- `GET http://localhost:8000/api/v1/health/live` → `{"status":"ok"}`
- `GET http://localhost:8000/api/v1/health/ready` → `{"status":"ok","database":"ok"}`

### 4. Set up and run the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://localhost:8000`.

---

## Verification Commands

You can use `make <target>` on Unix/WSL or `.\scripts\tasks.ps1 <task>` on Windows PowerShell:

| Check | Backend | Frontend |
|---|---|---|
| Lint & Format | `ruff check .` & `ruff format --check .` | `npm run lint` & `npm run format:check` |
| Type Check | `mypy app tests` | `npm run typecheck` |
| Tests | `pytest --cov=app --cov-fail-under=70` | `npm test` |
| Production Build | — | `npm run build` |

---

## Documentation

- [Product Scope](docs/product-scope.md)
- [User Stories](docs/stories.md)
- [Journey Maps](docs/journey-maps.md)
- [State Machines](docs/state-machines.md)
- [Conceptual Entities](docs/entities.md)
- [API Conventions](docs/api-conventions.md)
- [Prioritized Backlog](docs/backlog.md)
- [Risk Register](docs/risk-register.md)
- [Architecture Overview](docs/architecture.md)
- [ADR-001: Modular Monolith](docs/adrs/ADR-001-modular-monolith.md)
