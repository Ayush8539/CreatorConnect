# Contributing to CreatorConnect

## Git Workflow

- **Trunk-based development:** Branch off `main` using short-lived branches and merge via pull request (squash merge).
- **Branch naming:** `feature/<topic>`, `fix/<topic>`, or `chore/<topic>`.
- **Commit style:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`).
- **Phase tags:** Tag a release at the completion of each phase.

## Definition of Done

Before opening or merging a pull request:
- [ ] Self-review completed against project layering and Phase 0 rules.
- [ ] Lint (`ruff`, `eslint`, `prettier`) and strict type checks (`mypy`, `tsc`) pass.
- [ ] Backend (`pytest`) and frontend (`vitest`) suites pass; new behavior includes tests.
- [ ] UI views implement loading, empty, and error states and work at mobile width.
- [ ] Authorization is enforced on the server.
- [ ] Any schema changes include reversible Alembic migrations.
- [ ] Relevant documentation is updated.
