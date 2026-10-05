import {
  recordInvoicePost,
  recordStockUnits,
} from "../lib/business-metrics.js";
import { withTransaction, type DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { withSpan } from "../lib/telemetry.js";
import { toPostingLines } from "../mappers/invoice-draft.mapper.js";
import {
  claimStagedDraft,
  type DraftHydrated,
  findDraftById,
  setDraftStatusIf,
} from "../repositories/invoice-draft.repository.js";
import { setPartPrice } from "../repositories/part.repository.js";
import {
  findPoById,
  receivePoIfOpen,
  receivedByPo,
} from "../repositories/purchase-order.repository.js";
import { markReordersReceived } from "../repositories/reorder.repository.js";
import { fillReceiptCost, insertMove } from "../repositories/stock-move.repository.js";
import type {
  PostInvoiceInput,
  PostInvoiceResult,
} from "../types/invoice-draft.types.js";
import { AppError } from "../util/app-error.js";
import { poIdsOf } from "../repositories/invoice.repository.js";
import { notStagedError } from "./invoice-draft.service.js";

const ANY_PO = { supplierId: null };

function sumUnits(draft: DraftHydrated): number {
  return draft.lines.reduce((sum, l) => sum + l.qty, 0);
}

function postedResult(
  draft: DraftHydrated,
  outcome: PostInvoiceResult["outcome"],
): PostInvoiceResult {
  const units = sumUnits(draft);
  const result: PostInvoiceResult = {
    id: draft._id.toString(),
    status: "posted",
    outcome,
    units,
    message:
      outcome === "posted"
        ? `Posted: ${units} units into stock.`
        : `Invoice ${draft.invoice_no} is already posted. Nothing changed.`,
  };
  if (draft.po_id != null) result.poId = draft.po_id;
  return result;
}

async function resolveUnclaimed(
  id: string,
  session: DbSession,
): Promise<PostInvoiceResult> {
  const draft = await findDraftById(id, session);
  if (!draft) throw new AppError("NOT_FOUND", 404, "Invoice not found.");
  if (draft.status === "posted") return postedResult(draft, "already_posted");
  throw notStagedError(draft.invoice_no, draft.status);
}

function assertNotProforma(draft: DraftHydrated): void {
  if (draft.kind === "proforma")
    throw new AppError(
      "PROFORMA_NOT_POSTABLE",
      409,
      "A proforma is a quote, not a tax invoice. It can't be posted to stock.",
    );
}

function assertAllMatched(draft: DraftHydrated): void {
  const open = draft.lines.find((l) => !l.sku);
  if (open)
    throw new AppError(
      "UNMATCHED_LINES",
      409,
      `Line "${open.description}" is not matched to a part yet.`,
    );
}

async function receiveLines(
  draft: DraftHydrated,
  userId: string,
  at: Date,
  session: DbSession,
): Promise<void> {
  const ref = `${draft.supplier_name} · ${draft.invoice_no}`;
  // What the storekeeper already scanned in against the linked order is confirmed, not added a second time.
  const orders = poIdsOf(draft);
  const scannedBy = await receivedByPo(orders, session);
  const scanned = new Map<string, number>();
  for (const got of scannedBy.values()) for (const [sku, qty] of got) scanned.set(sku, (scanned.get(sku) ?? 0) + qty);
  for (const line of toPostingLines(draft.lines)) {
    const already = Math.min(line.qty, scanned.get(line.sku) ?? 0);
    scanned.set(line.sku, (scanned.get(line.sku) ?? 0) - already);
    if (already > 0 && line.rate !== null)
      for (const po of orders) await fillReceiptCost(po, line.sku, line.rate, session);
    if (line.qty - already <= 0) {
      if (line.rate !== null) await setPartPrice(line.sku, line.rate, at, session);
      continue;
    }
    await insertMove(
      {
        sku: line.sku,
        qty: line.qty - already,
        type: "receive",
        ref,
        by_user: userId,
        unit_cost: line.rate ?? undefined,
      },
      session,
    );
    await markReordersReceived(line.sku, session);
    if (line.rate !== null)
      await setPartPrice(line.sku, line.rate, at, session);
  }
}

async function receivePo(
  poId: string,
  at: Date,
  session: DbSession,
): Promise<void> {
  if (await receivePoIfOpen(poId, at, session)) return;
  const po = await findPoById(poId, ANY_PO, session);
  if (po?.stage === "received") return;
  throw new AppError(
    "PO_STAGE_CONFLICT",
    409,
    `${poId} can't be received now.`,
  );
}

async function postInSession(
  input: PostInvoiceInput,
  session: DbSession,
): Promise<PostInvoiceResult> {
  const at = new Date();
  const draft = await claimStagedDraft(input.id, at, session);
  if (!draft) return resolveUnclaimed(input.id, session);
  assertNotProforma(draft);
  assertAllMatched(draft);
  await receiveLines(draft, input.userId, at, session);
  for (const po of poIdsOf(draft)) await receivePo(po, at, session);
  return postedResult(draft, "posted");
}

async function markDuplicate(id: string): Promise<never> {
  await setDraftStatusIf(id, "staged", "duplicate");
  const draft = await findDraftById(id);
  if (!draft) throw new AppError("NOT_FOUND", 404, "Invoice not found.");
  throw new AppError(
    "INVOICE_DUPLICATE",
    409,
    `Invoice ${draft.invoice_no} from ${draft.supplier_name} is already posted. This one is marked as a duplicate.`,
  );
}

async function postWithDuplicateGuard(
  input: PostInvoiceInput,
): Promise<PostInvoiceResult> {
  try {
    return await withTransaction((session) => postInSession(input, session));
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      return markDuplicate(input.id);
    throw err;
  }
}

export async function postInvoice(
  input: PostInvoiceInput,
): Promise<PostInvoiceResult> {
  return withSpan("invoice.post", async (span) => {
    const result = await postWithDuplicateGuard(input);
    span.setAttribute("app.invoice.units", result.units);
    recordInvoicePost(result.outcome);
    if (result.outcome === "posted") recordStockUnits("receive", result.units);
    const level = result.outcome === "posted" ? "info" : "debug";
    logger[level](
      {
        event: "invoice.posted",
        id: result.id,
        units: result.units,
        poId: result.poId,
        outcome: result.outcome,
      },
      "invoice.posted",
    );
    return result;
  });
}
