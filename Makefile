.PHONY: help db-up db-down migrate seed reset-db backend-dev frontend-dev test lint typecheck build

help:
	@echo "CreatorConnect task targets:"
	@echo "  db-up        Start local PostgreSQL via Docker Compose"
	@echo "  db-down      Stop local PostgreSQL"
	@echo "  migrate      Run Alembic migrations to head"
	@echo "  seed         Seed realistic development data (idempotent)"
	@echo "  reset-db     Ensure schema head, truncate tables, and reseed"
	@echo "  backend-dev  Run FastAPI development server"
	@echo "  frontend-dev Run Vite development server"
	@echo "  lint         Run backend and frontend linters/format checks"
	@echo "  typecheck    Run mypy and TypeScript strict checks"
	@echo "  test         Run backend pytest and frontend vitest suites"
	@echo "  build        Build frontend production bundle"

db-up:
	docker compose up -d postgres

db-down:
	docker compose down

migrate:
	cd backend && alembic upgrade head

seed:
	cd backend && python -m app.scripts.seed

reset-db:
	cd backend && alembic upgrade head && python -m app.scripts.seed --reset

backend-dev:
	cd backend && uvicorn app.main:app --reload --port 8000

frontend-dev:
	cd frontend && npm run dev

lint:
	cd backend && ruff check . && ruff format --check .
	cd frontend && npm run lint && npm run format:check

typecheck:
	cd backend && mypy app tests
	cd frontend && npm run typecheck

test:
	cd backend && pytest --cov=app --cov-fail-under=70
	cd frontend && npm test

build:
	cd frontend && npm run build
