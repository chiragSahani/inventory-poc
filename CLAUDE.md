# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

pnpm workspace monorepo (`server`, `web`), root has no scripts — run with `--filter` or `-r`, or `cd` into the package.

```
pnpm -r test                                   # all tests (do this before considering any change done)
pnpm --filter @inventory-poc/server test       # server tests only (vitest run)
pnpm --filter @inventory-poc/server test -- auth.routes   # single file, by name match
pnpm --filter web test                         # web tests only
pnpm --filter @inventory-poc/server dev         # API on :3000 (tsx --watch)
pnpm --filter web dev                           # Vite dev server, proxies /api -> :3000
pnpm --filter @inventory-poc/server typecheck   # tsc --noEmit, run per package (no root typecheck)
pnpm --filter web typecheck
pnpm --filter @inventory-poc/server lint        # eslint, run per package
pnpm --filter web lint
```

No test runner flag for a single test *case* — vitest filename matching is the unit here. Server tests need a local MongoDB replica set available via `mongodb-memory-server` (spun up per-run by `global-setup.ts`, no manual setup needed).

## Architecture

Two independent packages, no shared code between them:

- `server/` — Express 5 + TypeScript + Mongoose (MongoDB, replica set required for transactions) + Vitest. Strict layered architecture: routes → middleware → controllers → services → repositories → models, each layer only talks to the one directly below it. **Full conventions, file layout, naming, auth/session design, error codes, and the phase-by-phase endpoint inventory live in the `backend-api` skill — read it before touching any route, model, middleware, or backend test.**
- `web/` — React 19 + Vite + Tailwind 4 + TanStack Query. Colors come from `apple-tokens.css` design tokens through the Tailwind theme only; raw hex literals are an ESLint error (enforced, not just convention). Styling/UX reference: `design/apple-hig.md`.

Domain rules (data model, append-only stock ledger, two-role approval, demand forecasting, WhatsApp payload security, user-facing copy tone) are decided ground truth in the **`spare-parts-domain` skill** — consult it before changing parts/stock/issue-request/purchase-order/invoice logic anywhere in either package, not just the obvious files.

Subagents in `.claude/agents/` own specific slices (`api-builder`, `schema-migrator`, `forecast-agent`, `whatsapp-agent`, `frontend-agent`, `qa-agent`, `planner`) — check there before assuming which agent should do a given piece of work.

Design docs for in-flight phases live under `design/` (`phase2-plan.md`, `phase3-plan.md`, `auth-sessions-plan.md`, `import-plan.md`, `labels-plan.md`) — read the relevant plan before extending that area.
