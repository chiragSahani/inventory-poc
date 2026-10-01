import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { InvoiceDraft, type InvoiceDraftDoc } from "../models/InvoiceDraft.js";
import type {
  DraftInsertDoc,
  DraftStatus,
} from "../types/invoice-draft.types.js";

export type DraftHydrated = HydratedDocument<InvoiceDraftDoc>;

export async function insertDraft(
  doc: DraftInsertDoc,
  session?: DbSession,
): Promise<DraftHydrated> {
  const [created] = await InvoiceDraft.create([doc], { session });
  return created;
}

export async function findDraftById(
  id: string,
  session?: DbSession,
): Promise<DraftHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return InvoiceDraft.findById(id).session(session ?? null);
}

export async function listDrafts(
  status: DraftStatus | undefined,
  page: number,
  limit: number,
  session?: DbSession,
): Promise<{ docs: DraftHydrated[]; total: number }> {
  const filter = status ? { status } : {};
  const [docs, total] = await Promise.all([
    InvoiceDraft.find(filter)
      .sort({ created_at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .session(session ?? null),
    InvoiceDraft.countDocuments(filter).session(session ?? null),
  ]);
  return { docs, total };
}

export async function hasLiveDuplicate(
  supplierNameLc: string,
  invoiceNo: string,
  session?: DbSession,
): Promise<boolean> {
  const found = await InvoiceDraft.exists({
    supplier_name_lc: supplierNameLc,
    invoice_no: invoiceNo,
    status: { $in: ["staged", "posted"] },
  }).session(session ?? null);
  return found !== null;
}

export async function setLineSkuIfStaged(
  id: string,
  index: number,
  sku: string | null,
  session?: DbSession,
): Promise<DraftHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return InvoiceDraft.findOneAndUpdate(
    { _id: id, status: "staged", [`lines.${index}`]: { $exists: true } },
    { $set: { [`lines.${index}.sku`]: sku } },
    { new: true, session },
  );
}

export async function setDraftStatusIf(
  id: string,
  from: DraftStatus,
  to: DraftStatus,
  session?: DbSession,
): Promise<DraftHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return InvoiceDraft.findOneAndUpdate(
    { _id: id, status: from },
    { $set: { status: to } },
    { new: true, session },
  );
}

export async function claimStagedDraft(
  id: string,
  at: Date,
  session: DbSession,
): Promise<DraftHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return InvoiceDraft.findOneAndUpdate(
    { _id: id, status: "staged" },
    { $set: { status: "posted", posted_at: at } },
    { new: true, session },
  );
}
