import { withTransaction, type DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { isFullyReceived } from "../lib/po-view.js";
import { buildSummary, formatPoId, parseDateOnly } from "../mappers/purchase-order.mapper.js";
import { bumpCounter } from "../repositories/counter.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import {
  findPoById,
  insertPo,
  receivedByPo,
  replaceDraftFields,
  setPoFields,
  type PoHydrated,
} from "../repositories/purchase-order.repository.js";
import { markReordersReceived } from "../repositories/reorder.repository.js";
import { insertMove } from "../repositories/stock-move.repository.js";
import { findSupplierById } from "../repositories/supplier.repository.js";
import type { AuthUser } from "../types/auth.types.js";
import type { PoLine, PurchaseOrderViewDto } from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";
import { startOfTodayUtc, toViews, viewOf } from "./purchase-order-view.service.js";

const ANY = { supplierId: null };
const DAY_MS = 86_400_000;
const OPEN = ["ordered", "transit"];

export interface PoDraftInput {
  supplierId?: string;
  lines: PoLine[];
  expectedOn?: string | null;
  notes?: string | null;
}

const toDocLines = (lines: PoLine[]): { sku: string; qty: number; rate?: number; gst_rate?: number }[] =>
  lines.map((l) => ({
    sku: l.sku,
    qty: l.qty,
    ...(l.rate !== undefined ? { rate: l.rate } : {}),
    ...(l.gstRate !== undefined ? { gst_rate: l.gstRate } : {}),
  }));

async function requireParts(skus: string[], session?: DbSession): Promise<Map<string, string>> {
  const parts = await findPartsByIds(skus, session);
  if (parts.length !== new Set(skus).size) throw new AppError("NOT_FOUND", 404, "Part not found.");
  return new Map(parts.map((p) => [String(p._id), p.name]));
}

async function requireVendor(id: string, session?: DbSession): Promise<void> {
  const supplier = await findSupplierById(id, session);
  if (!supplier) throw new AppError("NOT_FOUND", 404, "Supplier not found.");
  if (supplier.blacklisted) throw new AppError("SUPPLIER_BLACKLISTED", 409, `${supplier.name} is blacklisted. Pick another vendor.`);
}

/** One draft order per vendor. Used by Low stock and by "New purchase order". */
export async function createDraft(input: PoDraftInput, userId: string): Promise<PurchaseOrderViewDto> {
  const doc = await withTransaction(async (session) => {
    if (input.supplierId) await requireVendor(input.supplierId, session);
    const names = await requireParts(input.lines.map((l) => l.sku), session);
    const id = formatPoId(await bumpCounter("po_seq", session));
    return insertPo(
      {
        _id: id,
        ...(input.supplierId ? { supplier_id: input.supplierId } : {}),
        lines: toDocLines(input.lines),
        summary: buildSummary(input.lines, names),
        created_by: userId,
        ...(input.expectedOn ? { expected_on: parseDateOnly(input.expectedOn) } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
      },
      session,
    );
  });
  return (await toViews([doc]))[0];
}

const conflict = (message: string): AppError => new AppError("PO_STAGE_CONFLICT", 409, message);

// Non-admin bodies carry no rates; the replacement must not wipe the ones already on the order.
async function keepRates(id: string, lines: PoLine[]): Promise<PoLine[]> {
  const current = await findPoById(id, ANY);
  const rates = new Map((current?.lines ?? []).map((l) => [l.sku, l.rate]));
  return lines.map((l) => {
    const rate = rates.get(l.sku);
    return rate != null ? { ...l, rate: Number(rate.toString()) } : l;
  });
}

export async function updateDraft(id: string, input: PoDraftInput, user: AuthUser): Promise<PurchaseOrderViewDto> {
  const names = await requireParts(input.lines.map((l) => l.sku));
  const lines = user.role === "admin" ? input.lines : await keepRates(id, input.lines);
  const set: Record<string, unknown> = { lines: toDocLines(lines), summary: buildSummary(input.lines, names) };
  const unset: Record<string, 1> = {};
  if (input.expectedOn) set.expected_on = parseDateOnly(input.expectedOn);
  else if (input.expectedOn === null) unset.expected_on = 1;
  if (input.notes) set.notes = input.notes;
  else if (input.notes === null) unset.notes = 1;
  if (input.supplierId) {
    const current = user.role === "admin" ? null : await findPoById(id, ANY);
    if (current && !current.supplier_id)
      throw new AppError("FORBIDDEN", 403, "Only the owner can pick the vendor for this order.");
    await requireVendor(input.supplierId);
    set.supplier_id = input.supplierId;
  }
  if (!(await replaceDraftFields(id, set, unset))) {
    await viewOf(id, user);
    throw conflict("Only a draft can be changed. This order has been sent.");
  }
  return viewOf(id, user);
}

export async function sendPo(id: string, user: AuthUser, expectedOn?: string): Promise<PurchaseOrderViewDto> {
  const current = await findPoById(id, ANY);
  if (!current) throw new AppError("NOT_FOUND", 404, `Purchase order ${id} not found.`);
  if (current.lines.length === 0) throw conflict("Add at least one part before sending.");
  if (!current.supplier_id) throw conflict("Pick the vendor before sending this order.");
  const supplier = await findSupplierById(current.supplier_id.toString());
  const expected = expectedOn
    ? parseDateOnly(expectedOn)
    : (current.expected_on ?? new Date(startOfTodayUtc().getTime() + (supplier?.lead_days ?? 7) * DAY_MS));
  const done = await setPoFields(
    id,
    { stage: "ordered", ordered_at: new Date(), approved_by: user.sub, expected_on: expected, held: false },
    { stage: "draft", cancelled_at: null },
  );
  if (!done) throw conflict(`${id} was already sent.`);
  return viewOf(id, user);
}

export async function cancelPo(id: string, user: AuthUser): Promise<PurchaseOrderViewDto> {
  const done = await setPoFields(id, { cancelled_at: new Date() }, { stage: { $ne: "received" }, cancelled_at: null, any_received: { $ne: true } });
  if (!done) {
    await viewOf(id, user);
    throw conflict("This order can't be cancelled now. If some of it arrived, close it instead.");
  }
  return viewOf(id, user);
}

/** Close short: nothing more is expected on this order. */
export async function closePo(id: string, user: AuthUser): Promise<PurchaseOrderViewDto> {
  const done = await setPoFields(id, { stage: "received", received_at: new Date() }, { stage: { $in: OPEN }, cancelled_at: null });
  if (!done) {
    await viewOf(id, user);
    throw conflict("Only an order that has been sent can be closed.");
  }
  return viewOf(id, user);
}

/**
 * Brings the order's stored flags in line with the ledger: whether anything has arrived, and when all of it
 * has, that it is received. `reopen` is for an undone receipt, which can make a received order open again.
 */
export async function syncPoReceipts(id: string, session?: DbSession, reopen = false): Promise<void> {
  const po: PoHydrated | null = await findPoById(id, ANY, session);
  if (!po || po.cancelled_at) return;
  const got = (await receivedByPo([id], session)).get(id);
  const lines = po.lines.map((l) => ({ qty: l.qty, receivedQty: got?.get(l.sku) ?? 0 }));
  const any = lines.some((l) => l.receivedQty > 0);
  const set: Record<string, unknown> = { any_received: any };
  const unset: Record<string, 1> = {};
  const complete = isFullyReceived(lines);
  if (complete && OPEN.includes(po.stage)) Object.assign(set, { stage: "received", received_at: new Date() });
  if (!complete && reopen && po.stage === "received" && po.received_at) {
    set.stage = po.dispatched_at ? "transit" : "ordered";
    unset.received_at = 1;
  }
  await setPoFields(id, set, {}, session, unset);
}

export async function receivePo(
  id: string,
  lines: { sku: string; qty: number }[],
  user: AuthUser,
): Promise<PurchaseOrderViewDto> {
  await withTransaction(async (session) => {
    const po = await findPoById(id, ANY, session);
    if (!po) throw new AppError("NOT_FOUND", 404, `Purchase order ${id} not found.`);
    if (po.cancelled_at || !OPEN.includes(po.stage)) throw conflict(`${id} can't be received now.`);
    const onOrder = new Set(po.lines.map((l) => l.sku));
    const stray = lines.find((l) => !onOrder.has(l.sku));
    if (stray) throw new AppError("VALIDATION_ERROR", 400, `${stray.sku} isn't on ${id}.`);
    for (const l of lines) {
      await insertMove({ sku: l.sku, qty: l.qty, type: "receive", ref: id, by_user: user.sub }, session);
      await markReordersReceived(l.sku, session);
    }
    await syncPoReceipts(id, session);
  });
  logger.info({ event: "po.received", id, lines: lines.length }, "po.received");
  return viewOf(id, user);
}
