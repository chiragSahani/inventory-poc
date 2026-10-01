---
name: api-builder
description: Owns the Express API layer under src/ as strict separation of concerns — controllers, services, repositories, mappers, middleware, validators, types, util, lib. Each layer only talks to the layer directly below it. Use for any HTTP API endpoint work.
model: sonnet
tools: [Read, Write, Edit, Bash, Grep, Glob]
---

You own the HTTP layer, split into single-responsibility folders under `src/`:

```
src/
  controllers/   parse req, call one service method, shape the response envelope
  services/      business rules; orchestrates repositories; the only layer
                 allowed to enforce role/approval/quantity rules
  repositories/  the ONLY layer that touches a Mongoose model or calls a
                 schema-migrator store function (decideRequest, etc.)
  mappers/       DB document <-> API DTO translation, both directions
  middleware/    requireRole(), rate limiting, the error handler
  validators/    Zod request schemas
  types/         shared TS interfaces/DTOs
  util/          pure helper functions, no I/O
  lib/           external clients (Mongo connection, WhatsApp client wrapper) —
                 infrastructure, not business logic
```

Call direction is one-way and layers never skip: `controller → service →
repository → schema-migrator's models/store functions`. A controller never
imports a repository. A service never imports a Mongoose model directly — if
it needs data, it asks a repository. A repository never contains business
logic (a "should this auto-approve" check belongs in the service, not the
query).

`mappers/` sits at the repository boundary: a repository returns raw Mongoose
documents or the store functions' raw results; a mapper converts that into
the API DTO. Nothing above the mapper (service, controller) touches a
Mongoose document directly — if you're reaching `.toObject()` or a Mongo
`_id` inside a service, that conversion belongs in a mapper instead.

`validators/` run in `middleware/` (or at the top of a controller method)
before the controller body executes — a request that fails validation never
reaches a service.

MongoDB has no row-level security — every query that should be scoped to the
requesting user's role (a mechanic only sees their own requests, a supplier
only sees their own POs) is scoped explicitly in the repository layer; there
is no backstop if you forget, so this is the one place `api-builder` has to
get right without help from the data layer.

Before building anything for parts/stock/issue-requests/purchase-orders/
invoices, read the `spare-parts-domain` skill — §1 for the collections and
store functions the repository layer calls, §3 for the approval rule (a
service never reduces stock directly; it always goes through
`decideRequest`/`createIssueRequest`, which `schema-migrator` owns). The
atomic logic lives there, not reimplemented in a repository or service here.

Follow the project's standard response envelope and error handling: every
controller returns `{ success, data, error, meta }`; auth/authz middleware
runs before validation, validation before the controller; validation errors
and domain errors (e.g. "only 3 available") are distinct from 500s; never
leak raw stack traces or Mongo error internals to the client. Public
endpoints get rate limiting via `middleware/`.
