---
name: backend-api
description: Decided conventions for the server/ backend (Express 5 + TS + Mongoose on a replica set + Vitest) — file layout, DB-vs-API naming, auth/JWT, response envelope, error codes and copy, test infra with MongoMemoryReplSet. Read before adding or changing any route, model, middleware, or backend test under server/.
---

# Backend API conventions (phase 1 decisions)

Ground truth for `server/`. Domain rules live in `spare-parts-domain`; this file is how they're wired in code.

## Layout (layered, per api-builder.md)
Call direction: routes → middleware (auth → role → validate) → controllers → services → repositories → models. Never skip a layer.
```
server/src/
  app.ts, server.ts
  routes/        <res>.routes.ts wires middleware → controller; index.ts mounts under /api
  controllers/   read res.locals.validated / req.params, call ONE service method, sendOk; next(err)
  services/      business rules; throw AppError(code, status, message); never import models
  repositories/  ONLY place that imports Mongoose models; no business logic
  mappers/       DB doc ↔ camelCase DTO (_id→sku, Decimal128→number, omit unset)
  validators/    Zod schemas, <res>.validator.ts
  middleware/    auth, validate (→ res.locals.validated), error (+ notFound), rate-limit
  types/         DTOs, Role/AuthUser, envelope, Express.Request augmentation
  util/          pure: AppError, response (sendOk/sendError), zod issue joiner
  lib/           env, logger, db, jwt
  models/        Mongoose schemas
  test/          global-setup, setup
server/scripts/seed-admin.ts   uses lib/db + repositories
```
No code comments. Tests sit next to the file they cover (`*.test.ts`).

## Data naming
- DB is snake_case, same as the skill (`wa_phone`, `password_hash`, `min_stock`, `by_user`, `created_at`). The API is camelCase. Route files do the mapping.
- Collections are named explicitly: `app_users`, `parts`, `stock_moves`.
- On `parts`, `_id` is the part code (String), shown as `sku` in the API. The 409 comes from the `_id` duplicate key (E11000).
- Timestamps are renamed to `created_at`/`updated_at`. `stock_moves` sets `updatedAt: false` because it is append-only: never update or delete a move, insert an `adjust` instead.
- `stock_moves` index: `{ sku: 1, created_at: 1 }`.
- `qty` must pass `Number.isInteger`. `price` and `unit_cost` are Decimal128 in the DB and a number in the API.
- `password_hash` has `select: false`. `WA_PHONE_RE = ^[1-9]\d{7,14}$`; normalise by stripping non-digits.
- POST /parts accepts an optional `supplierId` (24-hex; unknown supplier is 404) but never price fields. Prices come from posted invoices only.

## Stack / deps
- Runtime: express 5, mongoose, zod 4, jose (HS256), bcryptjs (cost 10), express-rate-limit, pino.
- Dev: vitest, supertest, mongodb-memory-server, eslint 9 flat + typescript-eslint, prettier.
- Env comes from Node's `--env-file-if-exists=.env` (no dotenv).
- TypeScript is NodeNext: relative imports end in `.js`. Named exports only.

## HTTP
- Success envelope: `{ success: true, data, error: null, meta }`.
- Error envelope: `{ success: false, data: null, error: { code, message }, meta: null }`.
- Middleware order: requireAuth → requireRole → Zod → handler.
- `requireAuth` is stateless. Deactivation only takes effect when the token expires (8h).
- Login is the only public endpoint and the only rate-limited one: 10 failures per 15 min per IP. Set `trust proxy` when deploying behind a proxy.
- Login always runs `bcrypt.compare`, against a dummy hash if the user isn't found. Unknown phone, inactive user and wrong password all get the identical 401.
- Pagination: `?page` (≥1, default 1) and `&limit` (1–100, default 20). `meta` is `{ page, limit, total }`.

## Error codes and copy
Copy follows skill §5: never say "SKU" to users, say "part code".

| Code | Status | Message |
|---|---|---|
| VALIDATION_ERROR | 400 | Per-field plain messages |
| BAD_REQUEST | 400 | "The request could not be read." |
| UNAUTHORIZED | 401 | "Please log in again." |
| INVALID_CREDENTIALS | 401 | "Wrong email or password." |
| FORBIDDEN | 403 | "You don't have permission to do this." |
| NOT_FOUND | 404 | "Part not found." / "Request {id} not found." |
| NOT_ENOUGH_STOCK | 409 | "Only {n} × {partName} available" (n floored at 0) |
| PART_EXISTS | 409 | "A part with code {sku} already exists." |
| RATE_LIMITED | 429 | "Too many tries. Please wait 15 minutes and try again." |
| INTERNAL_ERROR | 500 | "Something went wrong. Please try again." |

## Tests
- `global-setup.ts` starts `MongoMemoryReplSet.create({ replSet: { storageEngine: 'wiredTiger' } })` and calls `provide('mongoUri')`.
- `setup.ts` does four things:
  - It sets `MONGO_URI` from `inject` and generates a random `JWT_SECRET` before the app is imported.
  - Each file gets its own `test_<uuid>` DB.
  - It runs `await Model.init()` so unique indexes exist before the tests.
  - Collections are cleared with `deleteMany` in `beforeEach`, never dropped.
- Parts tests mint tokens with `signToken`, which avoids the login limiter.
- The 429 test goes last in its file.
- Run with `pnpm -r test` from the repo root.

## Email login and code (temporary until phone/WhatsApp)
- Identity is `email` for now; `wa_phone` stays required on AppUser. `POST /api/auth/login` accepts exactly one of `{ email, password }` or `{ waPhone, password }`. Success data is `{ token, user: { name, role } }`.
- `POST /api/auth/code/send { email }` always answers 200 `{ sent: true }`; unknown/inactive emails and a code younger than 30s are skipped silently. 10 requests per 15 min per IP.
- `POST /api/auth/code/verify { email, code }`: 6 digits, HMAC-hashed at rest (`login_codes`, TTL 10 min), 5 attempts, single use, one identical 401 `INVALID_CODE` for every failure. 10 failed per 15 min per IP.
- Mail goes through `lib/mailer.ts` only (nodemailer SMTP from `SMTP_*` and `MAIL_FROM`). Switching to Resend means replacing that file's body.
- Vitest gives each test file its own limiter memory, but `code.routes.test.ts` sits at the 10-per-IP limits: add tests by merging into existing ones or splitting a new file.

## Phase 2: stock moves and issue requests
Endpoints (all requireAuth; envelope and pagination as above):
- `POST /api/parts/:sku/moves` (admin, manager, store): `{ type: opening|receive|return|adjust, qty: int, ref? }`, qty > 0 except adjust (!= 0), 201 move DTO plus `onHand`. `GET` same path and roles, newest first, meta.
- `POST /api/issue-requests` (mechanic, store, manager, admin): `{ sku, qty >= 1, machine?, reason? }`, 201 `{ id, status, partName, stock, usualWeek, unusual, message }`; `via` is always `'app'`.
- `GET /api/issue-requests?page&limit&status=pending|approved|rejected` and `GET /:id` (same roles). A mechanic sees only own requests (scope built in `issue-request-query.service.ts`, applied in the repository); someone else's id is 404.
- `POST /api/issue-requests/:id/decision { approve }` (manager, admin only). Voting role and user come from the token, never the body. Always 200 with `{ id, status, outcome, message }`.
- Outcomes: `waiting`, `approved`, `rejected`, `already_voted`, `already_decided`, `held_back`. Two ok votes (manager and admin) are needed; any reject rejects.
- Supplier gets 403 on every issue-request route.

DB convention: services run multi-step work inside `withTransaction(fn)` from `lib/db.ts`, which retries the callback, so no side effects other than logging inside it. Every repository function takes a last optional `session?: DbSession`. Services import only `withTransaction` and `DbSession` from lib/db.

Locks: creates bump the `issue_seq` counter and the final approval bumps `part:<sku>`, so concurrent writers conflict and the loser retries on fresh data. On-hand never goes negative.

## Phase 3: suppliers, purchase orders, invoices
Plan: `design/phase3-plan.md`. Validators are `z.strictObject`; services do not validate bodies.
- Suppliers: `POST/PATCH /api/suppliers` (admin, manager), `GET /` and `/:id` (admin, manager, store). Non-hex or unknown id is 404 "Supplier not found.".
- Parts: `PATCH /api/parts/:sku { supplierId: string | null }` (admin, manager). `GET /parts` and `/:sku` give 403 to suppliers (mechanics keep access).
- POs: `POST /api/purchase-orders` (admin, manager, store) `{ supplierId, lines: [{ sku, qty }] }`, unique skus, 1-50 lines. `GET /` and `/:id` (staff plus supplier). `approve` and `hold` are admin only. `confirm` (optional `expectedOn` YYYY-MM-DD), `dispatch` and `cant-supply` are supplier only. Actions answer 200 `{ purchaseOrder, changed, message }`; a repeat is `changed: false`. Action bodies are empty or strict (`stage` in a body is 400).
- PO transitions: approve draft to ordered; hold a draft; confirm and dispatch from ordered (dispatch goes to transit) unless cant_supply; cant-supply only while ordered. Received is set only by posting an invoice.
- Supplier scoping: the repository filters `supplier_id` and excludes drafts; another supplier's PO or any draft is 404. The supplier link is read per request from `AppUser.supplier_id`; an unlinked or inactive supplier user gets 403.
- Invoice drafts: `POST/GET /api/invoice-drafts`, `GET /:id`, `PATCH /:id/lines/:index { sku | null }` (admin, manager, store; a non-integer or out-of-range index is 404 "Line not found."), `POST /:id/reject` (admin, manager), `POST /:id/post` (admin). `received_from` is always `"app"`. Rate must be > 0 with at most 2 decimals; qty an int >= 1; 1-100 lines.
- Posting: all lines must be matched (409 `UNMATCHED_LINES`); posted again is a 200 no-op (`already_posted`); rejected or duplicate is 409 `INVOICE_NOT_STAGED`; another posted copy of the same supplier and number is 409 `INVOICE_DUPLICATE`; a linked PO that is draft or cant_supply is 409 `PO_STAGE_CONFLICT` and the post rolls back. Prices change only through posting.
- New codes: `PO_STAGE_CONFLICT`, `UNMATCHED_LINES`, `INVOICE_NOT_STAGED`, `INVOICE_DUPLICATE` (all 409).
- Route tests share `test/route-helpers.ts` (`roleMatrix`, `supplierBearer`, `expectClean`).
