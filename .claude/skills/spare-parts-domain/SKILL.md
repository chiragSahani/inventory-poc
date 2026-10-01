---
name: spare-parts-domain
description: Ground-truth domain knowledge for this spare-parts inventory system — the data model, the demand-forecasting rule, the two-role approval rule, the WhatsApp payload security rule, and the copy tone. Consult this skill before touching parts/stock/issue-request/purchase-order/invoice code, before writing or changing any forecasting logic, before editing WhatsApp handlers or button payloads, and before writing any user-facing copy or status labels. Use it whenever a task would otherwise require re-deriving how stock moves, approvals, forecasting, or WhatsApp payloads are supposed to work — the answer is already decided here, don't re-derive it.
---

# Spare Parts Domain Knowledge

Decided facts about this system, not suggestions. The code excerpts below are the
prototype's actual implementation and are pasted verbatim — treat them as ground
truth for behavior, not as something to re-derive or "clean up" from scratch. If an
implementation needs to change, change it starting from this code, and update this
file to match.

## 1. Data model

**Database: MongoDB** (a replica set — required for the multi-document
transactions `decideRequest` and `postInvoice` rely on; a standalone `mongod`
cannot run them). The system was originally prototyped against Postgres/Supabase
— that version is kept below in §1a as a historical reference only. Collection
and field names below carry the same meaning the Postgres table/column names had;
where the two diverge (arrays instead of a join table, an app-level guard instead
of a constraint) it's called out explicitly.

- **parts** — `tracking` is `'bulk'` or `'serial'`. `criticality` is `'Vital'` /
  `'Essential'` / `'Desirable'`. Also carries `min_stock`, `lead_days`, `life_days`,
  and price fields (`price`, `price_source`, `price_at`) that get updated from
  posted invoices, never hand-edited. `_id` is the SKU.
- **stock_moves** is an **append-only ledger** — `qty` is positive for stock in,
  negative for stock out. Never update or delete a document to "fix" a quantity;
  insert a new `adjust` document instead. Current stock is always `sum(qty)` (see
  the `stock` view, a MongoDB view backed by an aggregation pipeline). Every
  stock-affecting action in the system (auto-approve, `decideRequest`,
  `postInvoice`) works by inserting a document here, never by writing to a balance
  field. Mongo won't stop application code from calling `updateOne`/`deleteOne` on
  this collection the way a Postgres constraint might — the append-only guarantee
  is enforced by convention plus, ideally, restricting the app's Mongo role to
  insert/find on this collection.
- **issue_requests** — two-role approval, one vote per role. There's no separate
  `approvals` table; each approval is a subdocument pushed into an `approvals`
  array on the request, and "one vote per role" is enforced atomically by a
  `findOneAndUpdate` guard (`{ _id, status: 'pending', 'approvals.role': { $ne: role } }`)
  rather than a table primary key — Mongo can't uniquely index within one
  document's array. Stock is not touched until `decideRequest` records the second
  approving vote. See §3.
- **purchase_orders** — stage machine: `draft → ordered → transit → received`
  (plus `held` / `cant_supply` flags off to the side). Admin approval moves
  `draft → ordered`; supplier confirms/dispatches move it into `transit`;
  receiving moves it to `received` (via `postInvoice`, not a direct stage write).
- **invoice_drafts** — staged (`status = 'staged'`) when a supplier invoice photo/PDF
  comes in, only becomes real stock and a real cost once `postInvoice` explicitly
  posts it (`status = 'posted'`). Duplicate invoices (same supplier + invoice_no)
  are flagged, not silently re-posted — see the partial unique index on
  `(supplier_name_lc, invoice_no)`. Mongo can't index a lowercased expression
  directly the way Postgres's `lower(supplier_name)` index could, so the app
  writes a normalised `supplier_name_lc` field alongside `supplier_name` and
  indexes that instead.

Canonical schema (MongoDB), collections + validators + indexes:

```javascript
// MongoDB schema for the WhatsApp flows. Run with mongosh against a replica set.
db.createCollection('app_users', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['name', 'role', 'wa_phone'],
  properties: {
    name: { bsonType: 'string' },
    role: { enum: ['admin', 'manager', 'store', 'mechanic', 'supplier'] },
    wa_phone: { bsonType: 'string' },          // digits only, with country code: 919800000001
    active: { bsonType: 'bool' },
  } } } });
db.app_users.createIndex({ wa_phone: 1 }, { unique: true });

db.createCollection('suppliers', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['name'],
  properties: {
    name: { bsonType: 'string' }, wa_phone: { bsonType: 'string' },
    gstin: { bsonType: 'string' }, lead_days: { bsonType: 'int' },
  } } } });

db.createCollection('purchase_orders', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'lines', 'stage'],
  properties: {
    _id: { bsonType: 'string' }, supplier_id: { bsonType: 'objectId' },
    lines: { bsonType: 'array' }, summary: { bsonType: 'string' },
    stage: { enum: ['draft', 'ordered', 'transit', 'received'] },
    held: { bsonType: 'bool' }, cant_supply: { bsonType: 'bool' },
    approved_by: { bsonType: 'objectId' },
    ordered_at: { bsonType: 'date' }, confirmed_at: { bsonType: 'date' },
    dispatched_at: { bsonType: 'date' }, expected_on: { bsonType: 'date' }, received_at: { bsonType: 'date' },
    created_at: { bsonType: 'date' },
  } } } });

db.createCollection('parts', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'name', 'tracking'],
  properties: {
    _id: { bsonType: 'string' },               // sku
    name: { bsonType: 'string' }, part_no: { bsonType: 'string' },
    category: { bsonType: 'string' }, machine: { bsonType: 'string' }, rack: { bsonType: 'string' },
    supplier_id: { bsonType: 'objectId' }, lead_days: { bsonType: 'int' },
    min_stock: { bsonType: 'int' }, life_days: { bsonType: 'int' },
    criticality: { enum: ['Vital', 'Essential', 'Desirable'] },
    tracking: { enum: ['bulk', 'serial'] },
    price: { bsonType: 'decimal' }, price_source: { bsonType: 'string' }, price_at: { bsonType: 'date' },
  } } } });

db.createCollection('stock_moves', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['sku', 'qty', 'type'],
  properties: {
    sku: { bsonType: 'string' }, qty: { bsonType: 'int' },   // + in, − out
    type: { enum: ['opening', 'receive', 'issue', 'return', 'adjust'] },
    ref: { bsonType: 'string' }, unit_cost: { bsonType: 'decimal' },
    by_user: { bsonType: 'objectId' }, created_at: { bsonType: 'date' },
  } } } });
db.stock_moves.createIndex({ sku: 1, created_at: 1 });
// Append-only: grant the app's Mongo user insert/find here, not update/remove —
// that's the closest Mongo equivalent to the Postgres "never mutate a row" convention.

db.createView('stock', 'stock_moves', [
  { $group: { _id: '$sku', on_hand: { $sum: '$qty' } } },
]);

db.createCollection('issue_requests', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'sku', 'qty', 'status'],
  properties: {
    _id: { bsonType: 'string' },               // 'R-0001'
    sku: { bsonType: 'string' }, qty: { bsonType: 'int', minimum: 1 },
    requested_by: { bsonType: 'objectId' }, machine: { bsonType: 'string' },
    reason: { bsonType: 'string' }, via: { bsonType: 'string' },
    status: { enum: ['pending', 'approved', 'rejected'] },
    unusual: { bsonType: 'bool' }, auto_reason: { bsonType: ['string', 'null'] },
    approvals: {                                // replaces the separate approvals table
      bsonType: 'array',
      items: { bsonType: 'object', required: ['role', 'ok'], properties: {
        role: { enum: ['manager', 'admin'] }, ok: { bsonType: 'bool' },
        via: { bsonType: 'string' }, user_id: { bsonType: 'objectId' }, decided_at: { bsonType: 'date' },
      } },
    },
    created_at: { bsonType: 'date' },
  } } } });
// One vote per role is enforced in code (see decideRequest below), not by a unique
// index — Mongo can't uniquely index within a single document's array elements.

db.createCollection('wa_events', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id'],
  properties: {
    _id: { bsonType: 'string' },                // the wamid itself
    from_phone: { bsonType: 'string' }, payload: { bsonType: 'object' }, received_at: { bsonType: 'date' },
  } } } });
// _id IS the wamid — inserting a duplicate wamid throws E11000 (duplicate key),
// which is the de-dup check. See recordWebhookOnce below.

db.createCollection('invoice_drafts', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['status', 'lines'],
  properties: {
    supplier_name: { bsonType: 'string' }, supplier_name_lc: { bsonType: 'string' },
    gstin: { bsonType: 'string' }, invoice_no: { bsonType: 'string' }, invoice_date: { bsonType: 'date' },
    lines: { bsonType: 'array' }, total_before_tax: { bsonType: 'decimal' },
    media_id: { bsonType: 'string' }, received_from: { bsonType: 'objectId' },
    status: { enum: ['staged', 'duplicate', 'posted', 'rejected'] },
    posted_at: { bsonType: 'date' }, created_at: { bsonType: 'date' },
  } } } });
db.invoice_drafts.createIndex(
  { supplier_name_lc: 1, invoice_no: 1 },
  { unique: true, partialFilterExpression: { status: 'posted' } });

db.createCollection('settings');
db.settings.insertOne({ _id: 'auto_approve', value: { on: true, limit: 150 } });

db.createCollection('counters');            // issue_seq equivalent — Mongo has no sequences
db.counters.insertOne({ _id: 'issue_seq', seq: 0 });
```

Store functions (MongoDB, Node driver) — the direct replacements for the Postgres
RPC functions. `decideRequest` and `postInvoice` each touch two collections and
must stay atomic the way the Postgres functions were inside a single transaction
body, so both use `session.withTransaction`:

```javascript
// store.js — MongoDB equivalents of the Postgres RPC functions in §1a.
import { MongoClient } from 'mongodb';

const client = new MongoClient(process.env.MONGO_URL);
const db = client.db('inventory');
const parts = db.collection('parts');
const stockMoves = db.collection('stock_moves');
const issueRequests = db.collection('issue_requests');
const settings = db.collection('settings');
const counters = db.collection('counters');
const invoiceDrafts = db.collection('invoice_drafts');
const waEvents = db.collection('wa_events');

async function onHand(sku, session) {
  const [row] = await stockMoves.aggregate(
    [{ $match: { sku } }, { $group: { _id: null, on_hand: { $sum: '$qty' } } }],
    { session }).toArray();
  return row?.on_hand ?? 0;
}

// Average weekly use over the last 13 weeks — mirrors usual_week() in §1a.
export async function usualWeek(sku) {
  const since = new Date(Date.now() - 91 * 86_400_000);
  const [row] = await stockMoves.aggregate([
    { $match: { sku, type: 'issue', created_at: { $gt: since } } },
    { $group: { _id: null, total: { $sum: '$qty' } } },
  ]).toArray();
  return -(row?.total ?? 0) / 13; // qty is negative for issues
}

async function nextIssueId(session) {
  const { value } = await counters.findOneAndUpdate(
    { _id: 'issue_seq' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after', session });
  return 'R-' + String(value.seq).padStart(4, '0');
}

// Creates a request; checks stock; flags unusual quantity; auto-approves routine
// low-value requests. Mirrors create_issue_request() in §1a line for line.
export async function createIssueRequest({ sku, qty, by, machine, reason, via }) {
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const part = await parts.findOne({ _id: sku }, { session });
      if (!part) throw new Error(`Unknown part ${sku}`);

      const onHandQty = await onHand(sku, session);
      const [pendingRow] = await issueRequests.aggregate(
        [{ $match: { sku, status: 'pending' } }, { $group: { _id: null, qty: { $sum: '$qty' } } }],
        { session }).toArray();
      const pending = pendingRow?.qty ?? 0;
      if (qty > onHandQty - pending) {
        throw new Error(`Only ${Math.max(onHandQty - pending, 0)} × ${part.name} available`);
      }

      const usual = await usualWeek(sku);
      const unusual = qty > Math.max(3, Math.ceil(usual * 2));
      const rule = (await settings.findOne({ _id: 'auto_approve' }, { session }))?.value ?? {};
      const auto = !!rule.on && !unusual && part.price != null
        && part.price * qty <= rule.limit && part.criticality !== 'Vital';

      const id = await nextIssueId(session);
      const doc = {
        _id: id, sku, qty, requested_by: by, machine, reason, via,
        unusual, approvals: [],
        status: auto ? 'approved' : 'pending',
        auto_reason: auto ? `Normal quantity, value ${part.price * qty} under limit ${rule.limit}` : null,
        created_at: new Date(),
      };
      await issueRequests.insertOne(doc, { session });
      if (auto) {
        await stockMoves.insertOne(
          { sku, qty: -qty, type: 'issue', ref: `${id} · ${machine ?? ''}`, by_user: by, created_at: new Date() },
          { session });
      }
      result = { id, status: doc.status, part_name: part.name, stock: onHandQty,
        usual_week: Math.round(usual * 10) / 10, unusual };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

// One vote per role. Stock moves only when manager AND admin approve. Safe to call
// twice. Mirrors decide_request() in §1a.
export async function decideRequest({ request, role, ok, via, user }) {
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const req = await issueRequests.findOne({ _id: request }, { session });
      if (!req) throw new Error(`Unknown request ${request}`);
      if (req.status !== 'pending') {
        result = { status: req.status, message: `${request} is already ${req.status}. Nothing changed.` };
        return;
      }

      // Atomic "insert vote if this role hasn't voted yet" — the Mongo equivalent
      // of the approvals table's (request_id, role) primary key + on conflict do nothing.
      const voted = await issueRequests.findOneAndUpdate(
        { _id: request, status: 'pending', 'approvals.role': { $ne: role } },
        { $push: { approvals: { role, ok, via, user_id: user, decided_at: new Date() } } },
        { session, returnDocument: 'after' });
      if (!voted.value) {
        result = { status: 'pending', message: 'You already answered this one.' };
        return;
      }

      if (!ok) {
        await issueRequests.updateOne({ _id: request }, { $set: { status: 'rejected' } }, { session });
        result = { status: 'rejected', message: `Rejected ${request}.` };
        return;
      }

      const votes = voted.value.approvals.filter(a => a.ok).length;
      if (votes < 2) {
        result = { status: 'pending', message: `Approved ${request}. Waiting for the other approver.` };
        return;
      }

      const stock = await onHand(req.sku, session);
      if (stock < req.qty) {
        // Not enough stock any more — roll back this vote so it can be re-cast
        // once stock is back, same as the Postgres version deleting the approval row.
        await issueRequests.updateOne({ _id: request }, { $pull: { approvals: { role } } }, { session });
        result = { status: 'pending', message: `Only ${stock} in stock now. Not approved yet.` };
        return;
      }

      await stockMoves.insertOne(
        { sku: req.sku, qty: -req.qty, type: 'issue', ref: `${request} · ${req.machine ?? ''}`,
          by_user: req.requested_by, created_at: new Date() },
        { session });
      await issueRequests.updateOne({ _id: request }, { $set: { status: 'approved' } }, { session });
      result = { status: 'approved', message: `Approved ${request}. Stock updated; the store will hand it over.` };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

// Posts a staged, fully matched invoice: stock in at invoice cost, latest price
// saved. Mirrors post_invoice() in §1a.
export async function postInvoice({ draft, user }) {
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const d = await invoiceDrafts.findOne({ _id: draft }, { session });
      if (d.status !== 'staged') throw new Error(`Invoice is ${d.status}`);

      let units = 0;
      for (const line of d.lines) {
        if (!line.sku) throw new Error(`Line "${line.description}" is not matched to a part`);
        await stockMoves.insertOne({
          sku: line.sku, qty: line.qty, type: 'receive',
          ref: `${d.supplier_name} · ${d.invoice_no}`, unit_cost: line.rate ?? null,
          by_user: user, created_at: new Date(),
        }, { session });
        if (line.rate != null) {
          await parts.updateOne({ _id: line.sku },
            { $set: { price: line.rate, price_source: 'Invoice', price_at: new Date() } }, { session });
        }
        units += line.qty;
      }
      await invoiceDrafts.updateOne({ _id: draft }, { $set: { status: 'posted', posted_at: new Date() } }, { session });
      result = { units };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

// Weighted average cost per part (for stock value) — mirrors the part_cost view in §1a.
export async function partCost(sku) {
  const [row] = await stockMoves.aggregate([
    { $match: { sku, type: 'receive', unit_cost: { $ne: null } } },
    { $group: { _id: null, num: { $sum: { $multiply: ['$qty', '$unit_cost'] } }, den: { $sum: '$qty' } } },
  ]).toArray();
  return row && row.den ? row.num / row.den : null;
}

// Requests still waiting for a given approver — mirrors pending_for_role() in §1a.
export function pendingForRole(role) {
  return issueRequests.find(
    { status: 'pending', approvals: { $not: { $elemMatch: { role } } } },
    { projection: { _id: 1 } }).toArray();
}

// Records an inbound webhook exactly once — an insert on a re-delivered wamid
// throws E11000 (duplicate key), which the caller treats as "already processed."
export async function recordWebhookOnce(wamid, fromPhone, payload) {
  try {
    await waEvents.insertOne({ _id: wamid, from_phone: fromPhone, payload, received_at: new Date() });
    return true;
  } catch (e) {
    if (e.code === 11000) return false;
    throw e;
  }
}
```

Phase 3 additions to the schema above: `app_users.supplier_id` (ObjectId, links a supplier user to a supplier), `invoice_drafts.po_id` (String, optional PO to receive on posting), `purchase_orders.created_by` (String, user id). Details in `design/phase3-plan.md`.

### 1a. Prior prototype (Postgres/Supabase) — superseded

Kept for historical reference only; do not build against this — §1 above is the
current ground truth. This is what the system was originally prototyped on before
the decision to run on MongoDB.

```sql
-- Supabase / Postgres schema for the WhatsApp flows. Run in the SQL editor.
create table app_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text not null check (role in ('admin','manager','store','mechanic','supplier')),
  wa_phone text unique not null,            -- digits only, with country code: 919800000001
  active boolean not null default true
);
create table suppliers (
  id uuid primary key default gen_random_uuid(), name text not null, wa_phone text, gstin text, lead_days int default 7
);
create table purchase_orders (
  id text primary key, supplier_id uuid references suppliers, lines jsonb not null, summary text,
  stage text not null default 'draft' check (stage in ('draft','ordered','transit','received')),
  held boolean default false, cant_supply boolean default false, approved_by uuid references app_users,
  ordered_at timestamptz, confirmed_at timestamptz, dispatched_at timestamptz, expected_on date, received_at timestamptz,
  created_at timestamptz default now()
);
create table parts (
  sku text primary key, name text not null, part_no text, category text, machine text, rack text,
  supplier_id uuid references suppliers, lead_days int, min_stock int, life_days int,
  criticality text check (criticality in ('Vital','Essential','Desirable')),
  tracking text not null default 'bulk' check (tracking in ('bulk','serial')),
  price numeric(12,2), price_source text, price_at timestamptz
);
create table stock_moves (
  id bigserial primary key, sku text not null references parts, qty int not null,   -- + in, − out
  type text not null check (type in ('opening','receive','issue','return','adjust')),
  ref text, unit_cost numeric(12,2), by_user uuid references app_users, created_at timestamptz not null default now()
);
create view stock as select p.sku, coalesce(sum(m.qty),0)::int as on_hand from parts p left join stock_moves m using (sku) group by p.sku;

create table issue_requests (
  id text primary key, sku text not null references parts, qty int not null check (qty > 0),
  requested_by uuid references app_users, machine text, reason text, via text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  unusual boolean not null default false, auto_reason text, created_at timestamptz not null default now()
);
create table approvals (
  request_id text references issue_requests, role text check (role in ('manager','admin')),
  ok boolean not null, via text, user_id uuid references app_users, decided_at timestamptz not null default now(),
  primary key (request_id, role)                                -- one vote per role, ever
);
create table wa_events (wamid text primary key, from_phone text, payload jsonb, received_at timestamptz default now());
create table invoice_drafts (
  id uuid primary key default gen_random_uuid(), supplier_name text, gstin text, invoice_no text, invoice_date date,
  lines jsonb not null, total_before_tax numeric, media_id text, received_from uuid references app_users,
  status text not null default 'staged' check (status in ('staged','duplicate','posted','rejected')),
  posted_at timestamptz, created_at timestamptz default now()
);
create unique index invoice_once on invoice_drafts (lower(supplier_name), invoice_no) where status = 'posted';
create table settings (key text primary key, value jsonb);
insert into settings values ('auto_approve', '{"on": true, "limit": 150}');

create sequence issue_seq;
create view issue_requests_view as
  select r.*, p.name as part_name, u.name as requested_by_name, u.wa_phone as requested_by_phone
  from issue_requests r join parts p using (sku) left join app_users u on u.id = r.requested_by;

-- Average weekly use over the last 13 weeks
create function usual_week(p_sku text) returns numeric language sql stable as $$
  select coalesce(-sum(qty),0)::numeric / 13 from stock_moves
  where sku = p_sku and type = 'issue' and created_at > now() - interval '91 days'
$$;

-- Creates a request; checks stock; flags unusual quantity; auto-approves routine low-value requests.
create function create_issue_request(p_sku text, p_qty int, p_by uuid, p_machine text, p_reason text, p_via text)
returns jsonb language plpgsql as $$
declare
  v_part parts; v_on_hand int; v_pending int; v_usual numeric; v_unusual boolean; v_rule jsonb; v_id text; v_auto boolean;
begin
  select * into v_part from parts where sku = p_sku for update;         -- serialises requests per part
  if not found then raise exception 'Unknown part %', p_sku; end if;
  select on_hand into v_on_hand from stock where sku = p_sku;
  select coalesce(sum(qty),0) into v_pending from issue_requests where sku = p_sku and status = 'pending';
  if p_qty > v_on_hand - v_pending then
    raise exception 'Only % × % available', greatest(v_on_hand - v_pending, 0), v_part.name;
  end if;
  v_usual := usual_week(p_sku);
  v_unusual := p_qty > greatest(3, ceil(v_usual * 2));
  select value into v_rule from settings where key = 'auto_approve';
  v_auto := (v_rule->>'on')::boolean and not v_unusual and v_part.price is not null
            and v_part.price * p_qty <= (v_rule->>'limit')::numeric and coalesce(v_part.criticality,'') <> 'Vital';
  v_id := 'R-' || lpad(nextval('issue_seq')::text, 4, '0');
  insert into issue_requests (id, sku, qty, requested_by, machine, reason, via, unusual, status, auto_reason)
  values (v_id, p_sku, p_qty, p_by, p_machine, p_reason, p_via, v_unusual,
          case when v_auto then 'approved' else 'pending' end,
          case when v_auto then format('Normal quantity, value %s under limit %s', v_part.price * p_qty, v_rule->>'limit') end);
  if v_auto then
    insert into stock_moves (sku, qty, type, ref, by_user) values (p_sku, -p_qty, 'issue', v_id || ' · ' || coalesce(p_machine,''), p_by);
  end if;
  return jsonb_build_object('id', v_id, 'status', case when v_auto then 'approved' else 'pending' end,
    'part_name', v_part.name, 'stock', v_on_hand, 'usual_week', round(v_usual, 1), 'unusual', v_unusual);
end $$;

-- One vote per role. Stock moves only when manager AND owner approve. Safe to call twice.
create function decide_request(p_request text, p_role text, p_ok boolean, p_via text, p_user uuid)
returns jsonb language plpgsql as $$
declare v_req issue_requests; v_on_hand int; v_votes int;
begin
  select * into v_req from issue_requests where id = p_request for update;
  if not found then raise exception 'Unknown request %', p_request; end if;
  if v_req.status <> 'pending' then
    return jsonb_build_object('status', v_req.status, 'message', format('%s is already %s. Nothing changed.', p_request, v_req.status));
  end if;
  insert into approvals (request_id, role, ok, via, user_id) values (p_request, p_role, p_ok, p_via, p_user)
  on conflict (request_id, role) do nothing;
  if not found then return jsonb_build_object('status','pending','message','You already answered this one.'); end if;
  if not p_ok then
    update issue_requests set status = 'rejected' where id = p_request;
    return jsonb_build_object('status','rejected','message', format('Rejected %s.', p_request));
  end if;
  select count(*) into v_votes from approvals where request_id = p_request and ok;
  if v_votes < 2 then
    return jsonb_build_object('status','pending','message', format('Approved %s. Waiting for the other approver.', p_request));
  end if;
  select on_hand into v_on_hand from stock where sku = v_req.sku;
  if v_on_hand < v_req.qty then
    delete from approvals where request_id = p_request and role = p_role;
    return jsonb_build_object('status','pending','message', format('Only %s in stock now. Not approved yet.', v_on_hand));
  end if;
  insert into stock_moves (sku, qty, type, ref, by_user)
  values (v_req.sku, -v_req.qty, 'issue', p_request || ' · ' || coalesce(v_req.machine,''), v_req.requested_by);
  update issue_requests set status = 'approved' where id = p_request;
  return jsonb_build_object('status','approved','message', format('Approved %s. Stock updated; the store will hand it over.', p_request));
end $$;

-- Posts a staged, fully matched invoice: stock in at invoice cost, latest price saved.
create function post_invoice(p_draft uuid, p_user uuid) returns jsonb language plpgsql as $$
declare v_d invoice_drafts; v_l jsonb; v_units int := 0;
begin
  select * into v_d from invoice_drafts where id = p_draft for update;
  if v_d.status <> 'staged' then raise exception 'Invoice is %', v_d.status; end if;
  for v_l in select * from jsonb_array_elements(v_d.lines) loop
    if v_l->>'sku' is null then raise exception 'Line "%" is not matched to a part', v_l->>'description'; end if;
    insert into stock_moves (sku, qty, type, ref, unit_cost, by_user)
    values (v_l->>'sku', (v_l->>'qty')::int, 'receive', v_d.supplier_name || ' · ' || v_d.invoice_no, nullif(v_l->>'rate','')::numeric, p_user);
    if v_l->>'rate' is not null then
      update parts set price = (v_l->>'rate')::numeric, price_source = 'Invoice', price_at = now() where sku = v_l->>'sku';
    end if;
    v_units := v_units + (v_l->>'qty')::int;
  end loop;
  update invoice_drafts set status = 'posted', posted_at = now() where id = p_draft;
  return jsonb_build_object('units', v_units);
end $$;

-- Weighted average cost per part (for stock value)
create view part_cost as
  select sku, sum(qty * unit_cost) / nullif(sum(qty),0) as avg_cost
  from stock_moves where type = 'receive' and unit_cost is not null group by sku;

-- Requests still waiting for a given approver (used when someone types just "ok" in the group)
create function pending_for_role(p_role text) returns table (id text) language sql stable as $$
  select r.id from issue_requests r
  where r.status = 'pending' and not exists (select 1 from approvals a where a.request_id = r.id and a.role = p_role)
$$;
```

## 2. Forecasting rule

Classify a part's demand pattern **before** forecasting — the pattern picks the
method, not the other way around:

- **steady** (issued in ≥50% of weeks): exponential smoothing (weight 0.3) over
  weekly issue totals.
- **occasional / lumpy** (issued in <50% of weeks): Croston-style —
  average lot size ÷ average gap between issues. **Never** use a plain moving
  average on intermittent data; it systematically underestimates lumpy demand.
- **rising / slowing**: override when the last-4-week rate diverges sharply from
  the whole-period average — `>1.6x` average = rising, `<0.4x` average = slowing.
  Only kicks in once there are ≥3 issue events.
- **idle**: no issues in the window at all.

**Never forecast through a stockout period** — a stretch where demand was
suppressed because there was no stock doesn't reflect real demand, it reflects the
stockout. Log unfulfillable requests (the "only N available" rejections from
`create_issue_request`) separately so they can inform demand without corrupting the
issue-history-based forecast.

`since` (the forecast window start) must be the part's actual first movement date,
not a hardcoded constant. The canonical TypeScript version below does this
correctly by taking `since: Date` as a parameter — follow that. The minified JS
variant underneath is the prototype **as originally shipped**, which hardcodes a
`DATA_START` constant; that's a known prototype shortcut carried over from being
seeded off one historical register, not a pattern to copy into new code.

Canonical version (TypeScript):

```typescript
export type Pattern = 'idle' | 'steady' | 'occasional' | 'rising' | 'slowing';
export type Confidence = 'Low' | 'Medium' | 'High' | '—';

export interface StockMove { qty: number; created_at: string; }
export interface ForecastResult {
  weeks: number[];
  events: number;
  rate: number;      // units per day
  pattern: Pattern;
  conf: Confidence;
}

const DAY_MS = 86_400_000;

/**
 * Classifies a part's demand pattern from its issue history, then forecasts
 * the daily rate with the method that fits the pattern:
 *  - steady:      exponential smoothing (weight 0.3) on weekly issue totals
 *  - occasional:  Croston-style — average lot size ÷ average gap between issues
 *  - rising/slowing: overridden when the last 4 weeks diverge sharply from
 *    the whole-period average (>1.6x = rising, <0.4x = slowing)
 *
 * `since` should be the part's first movement date (or account start), not a
 * fixed constant — the prototype hardcodes DATA_START because it's seeded
 * from one historical register; the real app must not.
 */
export function forecast(moves: StockMove[], since: Date, now: Date = new Date()): ForecastResult {
  const nW = Math.max(4, Math.ceil((now.getTime() - since.getTime()) / DAY_MS / 7));
  const weeks = new Array<number>(nW).fill(0);

  const issues = moves.filter(m => m.qty < 0);
  for (const m of issues) {
    const w = Math.min(nW - 1, Math.max(0, Math.floor(
      (new Date(m.created_at).getTime() - since.getTime()) / DAY_MS / 7
    )));
    weeks[w] -= m.qty; // qty is negative for issues, so this adds the positive amount
  }

  const events = issues.length;
  const total = weeks.reduce((a, v) => a + v, 0);
  if (!events) return { weeks, events, rate: 0, pattern: 'idle', conf: '—' };

  const nonZeroWeeks = weeks.filter(v => v > 0).length;
  const base = total / (nW * 7); // overall average per day

  let rate: number;
  let pattern: Pattern;

  if (nonZeroWeeks / nW >= 0.5) {
    // Steady: used most weeks — exponential smoothing over weekly totals
    let level = weeks.slice(0, 4).reduce((a, v) => a + v, 0) / 4;
    for (const v of weeks) level = 0.3 * v + 0.7 * level;
    rate = Math.max(level / 7, base * 0.5);
    pattern = 'steady';
  } else {
    // Occasional/intermittent: Croston-style — avg lot size ÷ avg gap
    // (nW / nonZeroWeeks) approximates the average gap between issues, in weeks
    rate = (total / nonZeroWeeks) / ((nW / nonZeroWeeks) * 7);
    pattern = 'occasional';
  }

  const recent = weeks.slice(-4).reduce((a, v) => a + v, 0) / 28;
  if (events >= 3 && recent > 1.6 * base) {
    pattern = 'rising';
    rate = 0.5 * recent + 0.5 * rate;
  } else if (events >= 3 && recent < 0.4 * base) {
    pattern = 'slowing';
    rate = 0.7 * rate + 0.3 * recent;
  }

  const conf: Confidence = events >= 6 ? 'High' : events >= 3 ? 'Medium' : 'Low';
  return { weeks, events, rate, pattern, conf };
}
```

As-originally-shipped prototype (minified JS — hardcoded `DATA_START`, kept here
only as a historical reference, not a pattern to reuse):

```javascript
function forecast(ms){
  const t=today(), nW=Math.max(4,Math.ceil((t-DATA_START)/DAY/7)), weeks=Array(nW).fill(0);
  const iss=ms.filter(m=>m.qty<0);
  iss.forEach(m=>{const w=Math.floor((new Date(m.date)-DATA_START)/DAY/7);weeks[Math.min(nW-1,Math.max(0,w))]-=m.qty});
  const events=iss.length, total=weeks.reduce((a,v)=>a+v,0);
  if(!events) return {weeks,events,rate:0,pattern:'idle',conf:'—'};
  const nz=weeks.filter(v=>v>0).length, base=total/(nW*7);
  let rate, pattern;
  if(nz/nW>=0.5){ // steady: exponential smoothing of weekly use
    let lvl=weeks.slice(0,4).reduce((a,v)=>a+v,0)/4; for(const v of weeks) lvl=0.3*v+0.7*lvl;
    rate=Math.max(lvl/7,base*0.5); pattern='steady';
  } else { // occasional: Croston-style average size ÷ average gap
    rate=(total/nz)/((nW/nz)*7); pattern='occasional';
  }
  const recent=weeks.slice(-4).reduce((a,v)=>a+v,0)/28;
  if(events>=3&&recent>1.6*base){pattern='rising';rate=0.5*recent+0.5*rate}
  else if(events>=3&&recent<0.4*base){pattern='slowing';rate=0.7*rate+0.3*recent}
  return {weeks,events,rate,pattern,conf:events>=6?'High':events>=3?'Medium':'Low'};
}
```

## 3. Approval rule

An issue **never** reduces stock until both a manager and the admin (owner)
approve it — one vote per role, enforced by the atomic `findOneAndUpdate` guard
inside `decideRequest` (§1: `{ _id, status: 'pending', 'approvals.role': { $ne: role } }`,
run inside a Mongo transaction, so concurrent votes can't race). Stock only moves
on the second approving vote; calling `decideRequest` again after a decision is
safe (`status !== 'pending'` short-circuits). If stock dropped below the requested
quantity between votes, the second approval is held back and the earlier vote is
rolled back (`$pull`) rather than reducing stock into the negative.

Auto-approval (`createIssueRequest`) exists only for routine, low-value,
non-Vital requests: on by `settings.auto_approve.on`, request value at or under
`settings.auto_approve.limit` (₹150 by default, configurable), and:

- **never** for a `Vital` part, regardless of value, and
- **never** for an "unusual" quantity — `qty > Math.max(3, Math.ceil(usual * 2))`,
  i.e. more than double the trailing-13-week average weekly rate (`usualWeek(sku)`
  in §1), with a floor of 3 units so low-volume parts aren't flagged unusual on
  every request.

Everything that isn't auto-approved goes through the normal two-role flow above.

## 4. WhatsApp payload rule

Every button payload is HMAC-signed with an expiry (`signPayload(kind, id, role,
answer, ttlHours?)`) and carries `kind` / `id` / `role` / `answer`. On tap,
`onButton()` must:

1. Verify the signature and expiry via `readPayload(raw)` — an invalid or expired
   payload gets "This button has expired. Please open the app." and nothing else
   happens.
2. Check that the tapping phone's role (`user.role`, looked up from `wa_phone`,
   not trusted from the payload) matches `p.role` — otherwise "This approval
   belongs to someone else." A signed payload is proof the *button* is genuine;
   it is not proof of *who* tapped it, so the role check is mandatory even on a
   valid signature.

Every inbound webhook is de-duplicated by `wamid` before processing — `wa_events`
has `wamid` as its `_id`, so a re-delivered webhook (WhatsApp retries on slow
acks) can't double-process an approval or double-post an invoice.

**Note on the handler code below:** it's pasted verbatim from the original
Supabase-backed prototype, so `db.rpc(...)` / `db.from(...).select(...)` are
Supabase-client calls against the Postgres functions in §1a. The shape of the
flow — which handler calls which operation, in what order, with what fallback
messages — is still the ground truth; only the backing calls change under
MongoDB. Map them onto the §1 store functions like this when porting:

| Call in handlers.js below | MongoDB replacement (§1) |
| --- | --- |
| `db.rpc('decide_request', {...})` | `decideRequest({...})` |
| `db.rpc('create_issue_request', {...})` | `createIssueRequest({...})` |
| `db.rpc('post_invoice', {...})` | `postInvoice({...})` |
| `db.rpc('pending_for_role', {...})` | `pendingForRole(role)` |
| `db.from('app_users').select(...)` (userByPhone, approverPhone) | `db.collection('app_users').findOne({...})` |
| `db.from('parts').select(...)` | `db.collection('parts').find({...}).toArray()` |
| `db.from('invoice_drafts').insert({...})` | `db.collection('invoice_drafts').insertOne({...})` |
| `db.from('purchase_orders').update({...})` | `db.collection('purchase_orders').updateOne({...})` |
| `db.from('issue_requests_view').select(...)` | no Mongo view for this one — join `issue_requests` to `parts`/`app_users` in the app (e.g. `$lookup` or two finds) |
| wamid dedup (implicit in the webhook framework) | `recordWebhookOnce(wamid, from, payload)` — call first, skip processing if it returns `false` |

Handler module, verbatim (original Supabase-backed prototype):

```javascript
import { db } from './db.js';
import { sendTemplate, sendText, sendButtons, sendGroupText, signPayload, readPayload, downloadMedia } from './whatsapp.js';
import { parseRequest, readInvoice } from './ai.js';

const userByPhone = async phone => (await db.from('app_users').select('*').eq('wa_phone', phone).eq('active', true).maybeSingle()).data;
const approverPhone = async role => (await db.from('app_users').select('wa_phone').eq('role', role).eq('active', true).limit(1).maybeSingle()).data?.wa_phone;

export async function handleMessage(m) {
  const user = await userByPhone(m.from);
  if (!user) return; // unknown numbers never touch stock
  if (m.group_id) return onGroupMessage(user, m);                                     // message inside the Store team group
  if (m.type === 'button') return onButton(user, m.button.payload);                 // template quick reply
  if (m.type === 'interactive' && m.interactive.type === 'button_reply')
    return onButton(user, m.interactive.button_reply.id);                            // reply button
  if (m.type === 'text') return onText(user, m.text.body);
  if (m.type === 'document' || m.type === 'image') return onMedia(user, m);
}

async function onButton(user, raw) {
  const p = readPayload(raw);
  if (!p) return sendText(user.wa_phone, 'This button has expired. Please open the app.');
  if (p.role !== user.role) return sendText(user.wa_phone, 'This approval belongs to someone else.');

  if (p.kind === 'APR') {
    // Atomic in Postgres: locks the request, records the vote, moves stock when both approve.
    const { data, error } = await db.rpc('decide_request', {
      p_request: p.id, p_role: p.role, p_ok: p.answer === 'Y', p_via: 'whatsapp', p_user: user.id });
    if (error) return sendText(user.wa_phone, `Could not record that: ${error.message}`);
    await sendText(user.wa_phone, data.message);
    await groupPost(`${p.id}: ${user.name} ${p.answer === 'Y' ? 'approved' : 'rejected'}${data.status === 'approved' ? '. Fully approved, store will hand over.' : ''}`);
    if (data.status === 'approved') await notifyHandover(p.id);
    if (data.status === 'rejected') await notifyRequester(p.id, 'was not approved');
  }
  if (p.kind === 'PICK') { // mechanic chose one of the suggested parts
    const d = JSON.parse(Buffer.from(p.id, 'base64url').toString());
    return createRequest(user, d.sku, d.qty, d.machine, d.reason);
  }
  if (p.kind === 'PO') return onPurchaseOrder(user, p);
  if (p.kind === 'INV' && p.role === 'admin') return onInvoiceDecision(user, p);
}

async function onPurchaseOrder(user, p) {
  const { data: po } = await db.from('purchase_orders').select('*, supplier:suppliers(*)').eq('id', p.id).single();
  if (p.role === 'admin') {
    if (po.stage !== 'draft') return sendText(user.wa_phone, `${po.id} was already sent.`);
    if (p.answer !== 'Y') { await db.from('purchase_orders').update({ held: true }).eq('id', po.id); return sendText(user.wa_phone, `${po.id} kept on hold.`); }
    const expected = new Date(Date.now() + (po.supplier.lead_days || 7) * 864e5).toISOString().slice(0, 10);
    await db.from('purchase_orders').update({ stage: 'ordered', ordered_at: new Date().toISOString(), expected_on: expected, approved_by: user.id }).eq('id', po.id);
    await sendTemplate(po.supplier.wa_phone, 'purchase_order', [po.id, po.summary, expected],
      [signPayload('PO', po.id, 'supplier', 'C', 24 * 14), signPayload('PO', po.id, 'supplier', 'N', 24 * 14)]);
    return sendText(user.wa_phone, `${po.id} sent to ${po.supplier.name}. Expected by ${expected}.`);
  }
  if (p.role === 'supplier') {
    const patch = { C: { confirmed_at: new Date().toISOString() }, D: { stage: 'transit', dispatched_at: new Date().toISOString() }, N: { cant_supply: true } }[p.answer];
    if (patch) await db.from('purchase_orders').update(patch).eq('id', po.id);
    if (p.answer === 'C') await sendButtons(user.wa_phone, 'Thank you. Tap Dispatched when the goods leave.',
      [{ id: signPayload('PO', po.id, 'supplier', 'D', 24 * 14), title: 'Dispatched' }]);
    if (p.answer === 'N') await sendText(await approverPhone('admin'), `${po.supplier.name} cannot supply ${po.id}. Choose another supplier in the app.`);
  }
}

async function onInvoiceDecision(user, p) {
  if (p.answer !== 'Y') return sendText(user.wa_phone, 'Open Invoices in the app to review it.');
  const { data, error } = await db.rpc('post_invoice', { p_draft: p.id, p_user: user.id }); // adds stock, saves cost, closes PO
  return sendText(user.wa_phone, error ? `Not posted: ${error.message}` : `Posted: ${data.units} units into stock.`);
}

// ---- Store team group ----
// The bot posts updates there. Buttons don't work in groups, so approvers type "approve R-0012" / "reject R-0012".
// The webhook tells us which participant wrote (m.from), and we check that phone's role, so nobody can approve for someone else.
const GROUP = process.env.WA_GROUP_ID;
export const groupPost = text => GROUP ? sendGroupText(GROUP, text).catch(e => console.error('group post failed', e.message)) : null;

async function onGroupMessage(user, m) {
  if (m.group_id !== GROUP || m.type !== 'text') return;
  const body = m.text.body.trim();
  const cmd = body.match(/^(approve|approved|ok|haan|han|yes|reject|rejected|no|nahi)\b[\s:#-]*(r-?\d+)?/i);
  if (cmd) {
    if (!['manager', 'admin'].includes(user.role)) return groupPost('Only the manager or the owner can approve.');
    const ok = /^(approve|approved|ok|haan|han|yes)/i.test(cmd[1]);
    let id = cmd[2] ? 'R-' + cmd[2].replace(/\D/g, '').padStart(4, '0') : null;
    if (!id) { // "ok" alone: only if exactly one request is waiting for this person
      const { data: open } = await db.rpc('pending_for_role', { p_role: user.role });
      if (open?.length !== 1) return groupPost(`${open?.length || 0} requests are waiting. Please write the number, e.g. "approve R-0012".`);
      id = open[0].id;
    }
    const { data, error } = await db.rpc('decide_request', { p_request: id, p_role: user.role, p_ok: ok, p_via: 'whatsapp-group', p_user: user.id });
    return groupPost(error ? `${id}: ${error.message}` : `${user.name}: ${data.message}`);
  }
  if (user.role === 'mechanic') return onText(user, body, { inGroup: true });
}

async function onText(user, body, opts = {}) {
  if (user.role === 'mechanic') {
    const { data: parts } = await db.from('parts').select('sku,name,part_no');
    const r = await parseRequest(body, parts);
    const item = r.items?.[0];
    if (!item?.candidates?.length) return sendText(user.wa_phone, 'I could not find that part. Please send the part name or number.');
    if (item.candidates.length > 1) // ask, don't guess (free reply inside the 24h window)
      return sendButtons(user.wa_phone, `Which one do you need (${item.qty} pcs)?`,
        item.candidates.slice(0, 3).map(sku => ({
          id: signPayload('PICK', Buffer.from(JSON.stringify({ sku, qty: item.qty, machine: r.machine, reason: r.reason })).toString('base64url'), 'mechanic', 'Y', 2),
          title: parts.find(x => x.sku === sku)?.name || sku })));
    return createRequest(user, item.candidates[0], item.qty, r.machine, r.reason || body);
  }
  // store: replies to the daily count go here (compare numbers, ask the owner to accept differences)
}

export async function createRequest(user, sku, qty, machine, reason) {
  // create_issue_request applies the rules: stock check, "unusual quantity" flag, auto-approve limit.
  const { data: req, error } = await db.rpc('create_issue_request',
    { p_sku: sku, p_qty: qty, p_by: user.id, p_machine: machine, p_reason: reason, p_via: 'whatsapp' });
  if (error) return sendText(user.wa_phone, error.message);
  if (req.status === 'approved') return sendText(user.wa_phone, `${qty} × ${req.part_name} approved. Collect from the store.`);
  for (const role of ['manager', 'admin']) {
    const to = await approverPhone(role);
    await sendTemplate(to, 'issue_approval',
      [user.name, qty, req.part_name, machine || '-', req.stock, req.usual_week],
      [signPayload('APR', req.id, role, 'Y'), signPayload('APR', req.id, role, 'N')]);
  }
  await groupPost(`${req.id}: ${user.name} asks ${qty} × ${req.part_name} for ${machine || '-'}. In store ${req.stock}. Manager and owner: tap Approve in your own chat, or reply here "approve ${req.id}".`);
  return sendText(user.wa_phone, `Request ${req.id} sent for approval.`);
}

async function onMedia(user, m) {
  if (user.role !== 'supplier' && user.role !== 'store') return;
  const media = m.document || m.image;
  const { buffer, mimeType } = await downloadMedia(media.id);
  const inv = await readInvoice(buffer, mimeType);
  // Match by part number (rules, not AI). Unmatched lines are left for a person in the app.
  const { data: parts } = await db.from('parts').select('sku,part_no,price');
  const norm = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const lines = inv.lines.map(l => {
    const hits = parts.filter(pt => norm(pt.part_no) && norm(pt.part_no) === norm(l.part_no));
    const hit = hits.length === 1 ? hits[0] : null;
    return { ...l, sku: hit?.sku || null, price_change: hit?.price && l.rate ? Math.round((l.rate / hit.price - 1) * 100) : null };
  });
  const { data: dup } = await db.from('invoice_drafts').select('id').eq('supplier_name', inv.supplier).eq('invoice_no', inv.invoice_no).maybeSingle();
  const allMatched = lines.every(l => l.sku) && !dup;
  const total = Math.round(lines.reduce((a, l) => a + (l.rate || 0) * l.qty, 0));
  const { data: draft } = await db.from('invoice_drafts').insert({
    supplier_name: inv.supplier, gstin: inv.gstin, invoice_no: inv.invoice_no, invoice_date: inv.invoice_date,
    lines, total_before_tax: total, media_id: media.id, received_from: user.id, status: dup ? 'duplicate' : 'staged' }).select().single();
  const owner = await approverPhone('admin');
  if (allMatched) await sendTemplate(owner, 'invoice_received', [inv.invoice_no, inv.supplier, lines.length, total],
    [signPayload('INV', draft.id, 'admin', 'Y'), signPayload('INV', draft.id, 'admin', 'N')]);
  else await sendTemplate(owner, 'invoice_needs_review', [inv.invoice_no, inv.supplier, lines.filter(l => !l.sku).length]);
}

async function notifyHandover(requestId) {
  const { data: r } = await db.from('issue_requests_view').select('*').eq('id', requestId).single();
  const store = await approverPhone('store');
  await sendTemplate(store, 'issue_approved', [r.id, r.qty, r.part_name, r.requested_by_name, r.machine]);
}
async function notifyRequester(requestId, text) {
  const { data: r } = await db.from('issue_requests_view').select('*').eq('id', requestId).single();
  await sendText(r.requested_by_phone, `Your request ${r.id} for ${r.qty} × ${r.part_name} ${text}.`);
}
```

## 5. Copy tone rule

Audience is a factory owner and a storekeeper — not developers. Write plain, short,
no jargon. No "SKU", "ledger", "intermittent demand", or other system-internal
vocabulary in anything user-facing.

Status words are exactly these five, always in this palette, no synonyms and no
extra statuses invented on the side:

- **Out of stock**
- **Order now**
- **Watch**
- **Healthy**
- **Not moving**

If a new situation seems to need a sixth status, it doesn't — map it onto the
closest one of these five instead.
