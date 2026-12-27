# ADR-001: Modular Monolith Architecture & Same-Origin API Proxy

- **Status:** Accepted
- **Date:** 2026-12-03
- **Phase:** Phase 1 — Foundations

## Context

CreatorConnect requires strong transactional guarantees (such as race-free role acceptance using row-level locking), tight consistency across projects/applications/workspaces, fast solo-developer iteration, and secure `httpOnly` cookie sessions.

## Decision

1. Build the backend as a **FastAPI modular monolith** backed by a single **PostgreSQL** database, enforcing strict internal layer boundaries (`routers -> services -> models`).
2. Serve the React + TypeScript SPA and `/api/v1` endpoints under **one browser origin** (Vite dev proxy locally; edge rewrite in production).
3. Exclude microservices, Kubernetes, and WebSockets from the MVP.

## Consequences

- **Positive:** Atomic multi-table transactions work naturally in one DB; zero cross-service network overhead; first-party `SameSite=Lax` `httpOnly` cookies avoid CORS/third-party cookie issues; simple local startup and CI.
- **Negative / Trade-off:** Independent horizontal scaling of individual modules is deferred until real traffic demands extracting a service along the existing `services/` boundary.
