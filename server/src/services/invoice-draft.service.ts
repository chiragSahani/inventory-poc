import {
  toDraftInsertDoc,
  toInvoiceDraftDto,
} from "../mappers/invoice-draft.mapper.js";
import {
  findDraftById,
  hasLiveDuplicate,
  insertDraft,
  listDrafts as listDraftsInDb,
  setDraftStatusIf,
  setLineSkuIfStaged,
} from "../repositories/invoice-draft.repository.js";
import {
  findPartById,
  findPartsByIds,
} from "../repositories/part.repository.js";
import { findPoById } from "../repositories/purchase-order.repository.js";
import { normaliseSupplierName } from "../mappers/invoice-draft.mapper.js";
import type {
  CreateDraftResult,
  CreateInvoiceDraftInput,
  DraftStatus,
  InvoiceDraftDto,
  ListInvoiceDraftsQuery,
  RejectDraftResult,
} from "../types/invoice-draft.types.js";
import { AppError } from "../util/app-error.js";

const ANY_PO = { supplierId: null };

const STATUS_PHRASE: Record<DraftStatus, string> = {
  staged: "staged",
  posted: "already posted",
  rejected: "rejected",
  duplicate: "marked as a duplicate",
};

function invoiceNotFound(): AppError {
  return new AppError("NOT_FOUND", 404, "Invoice not found.");
}

export function notStagedError(
  invoiceNo: string,
  status: DraftStatus,
): AppError {
  return new AppError(
    "INVOICE_NOT_STAGED",
    409,
    `Invoice ${invoiceNo} is ${STATUS_PHRASE[status]}. Nothing changed.`,
  );
}

async function validateRefs(input: CreateInvoiceDraftInput): Promise<void> {
  if (input.poId && !(await findPoById(input.poId, ANY_PO)))
    throw new AppError(
      "NOT_FOUND",
      404,
      `Purchase order ${input.poId} not found.`,
    );
  const skus = [...new Set(input.lines.flatMap((l) => (l.sku ? [l.sku] : [])))];
  if (skus.length === 0) return;
  if ((await findPartsByIds(skus)).length !== skus.length)
    throw new AppError("NOT_FOUND", 404, "Part not found.");
}

function createMessage(
  input: CreateInvoiceDraftInput,
  status: DraftStatus,
): string {
  const no = input.invoiceNo.trim();
  if (status === "duplicate")
    return `Invoice ${no} from ${input.supplierName.trim()} was already received. Marked as a duplicate.`;
  const open = input.lines.filter((l) => !l.sku).length;
  if (open === 0) return `Invoice ${no} saved. Ready to post.`;
  return `Invoice ${no} saved. ${open} lines still need a part.`;
}

export async function createInvoiceDraft(
  input: CreateInvoiceDraftInput,
): Promise<CreateDraftResult> {
  await validateRefs(input);
  const lc = normaliseSupplierName(input.supplierName);
  const dup = await hasLiveDuplicate(lc, input.invoiceNo.trim());
  const status: DraftStatus = dup ? "duplicate" : "staged";
  const doc = await insertDraft(toDraftInsertDoc(input, status));
  return {
    draft: toInvoiceDraftDto(doc),
    message: createMessage(input, status),
  };
}

export async function getInvoiceDraft(id: string): Promise<InvoiceDraftDto> {
  const doc = await findDraftById(id);
  if (!doc) throw invoiceNotFound();
  return toInvoiceDraftDto(doc);
}

export async function listInvoiceDrafts(
  query: ListInvoiceDraftsQuery,
): Promise<{ items: InvoiceDraftDto[]; total: number }> {
  const { docs, total } = await listDraftsInDb(
    query.status,
    query.page,
    query.limit,
  );
  return { items: docs.map(toInvoiceDraftDto), total };
}

export async function matchLine(
  id: string,
  index: number,
  sku: string | null,
): Promise<InvoiceDraftDto> {
  if (sku !== null && !(await findPartById(sku)))
    throw new AppError("NOT_FOUND", 404, "Part not found.");
  const updated = await setLineSkuIfStaged(id, index, sku);
  if (updated) return toInvoiceDraftDto(updated);
  const draft = await findDraftById(id);
  if (!draft) throw invoiceNotFound();
  if (index >= draft.lines.length)
    throw new AppError("NOT_FOUND", 404, "Line not found.");
  throw notStagedError(draft.invoice_no, draft.status);
}

export async function rejectInvoiceDraft(
  id: string,
): Promise<RejectDraftResult> {
  const updated = await setDraftStatusIf(id, "staged", "rejected");
  if (updated)
    return {
      draft: toInvoiceDraftDto(updated),
      changed: true,
      message: `Invoice ${updated.invoice_no} rejected.`,
    };
  const draft = await findDraftById(id);
  if (!draft) throw invoiceNotFound();
  if (draft.status !== "rejected")
    throw notStagedError(draft.invoice_no, draft.status);
  return {
    draft: toInvoiceDraftDto(draft),
    changed: false,
    message: `Invoice ${draft.invoice_no} was already rejected. Nothing changed.`,
  };
}
