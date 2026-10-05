import { logger } from "../lib/logger.js";
import { fileToMarkdown, readerConfigured } from "../lib/ocr/reader.js";
import { readInvoiceMarkdown } from "../lib/ocr/invoice-table.js";
import { findInvoice, findInvoiceFile, saveReadResult } from "../repositories/invoice.repository.js";
import type { InvoiceDetailDto } from "../types/invoice.types.js";
import { AppError } from "../util/app-error.js";
import { notStagedError } from "./invoice-draft.service.js";
import { suggestParts } from "./invoice-check.service.js";
import { getInvoice } from "./invoice.service.js";

export { readerConfigured };

// Only a match this sure is filled in; weaker guesses stay suggestions for the person to confirm.
const KEEP_AT = 90;

const NOT_SET_UP = new AppError("READER_NOT_CONFIGURED", 409, "Reading invoices from the file isn't set up on the server yet. Add the lines by hand for now.");

type Convert = typeof fileToMarkdown;

/**
 * Reads the lines out of an invoice's PDF or photo and saves them on the draft, to be checked by a person.
 * Lines already on the draft are only replaced when asked to.
 */
export async function readInvoice(id: string, replace = false, convert: Convert = fileToMarkdown, configured = readerConfigured()): Promise<InvoiceDetailDto> {
  if (!configured) throw NOT_SET_UP;
  const draft = await findInvoice(id);
  if (!draft) throw new AppError("NOT_FOUND", 404, "Invoice not found.");
  if (draft.status !== "staged" || draft.replaced_by) throw notStagedError(draft.invoice_no, draft.status);
  if (draft.lines.length > 0 && !replace) throw new AppError("INVOICE_HAS_LINES", 409, "This invoice already has lines. Read it again only if you want to replace them.");
  const file = draft.file_id ? await findInvoiceFile(String(draft.file_id)) : null;
  if (!file) throw new AppError("NOT_FOUND", 404, "This invoice has no file to read.");

  const at = new Date();
  const fail = async (message: string): Promise<never> => {
    await saveReadResult(id, { at, count: 0, error: message });
    throw new AppError("INVOICE_UNREADABLE", 422, message);
  };
  let markdown: string;
  try {
    markdown = await convert({ data: file.data, type: file.type, name: file.name ?? "invoice" });
  } catch (err) {
    logger.warn({ err, id }, "invoice.read_failed");
    return fail("The reader couldn't open this file. Add the lines by hand.");
  }
  const read = readInvoiceMarkdown(markdown);
  if (read.lines.length === 0) return fail("No table of items was found in this file. Add the lines by hand.");

  const suggestions = await suggestParts(read.lines.map((l) => l.description));
  const lines = read.lines.map((l, i) => {
    const s = suggestions[i];
    const sure = s && s.confidence >= KEEP_AT;
    return {
      description: l.description,
      sku: sure ? s.partId : null,
      qty: l.qty,
      rate: l.rate === null ? null : l.rate.toFixed(2),
      ...(l.hsn ? { hsn: l.hsn } : {}),
      ...(l.gstRate !== undefined ? { gst_rate: l.gstRate } : {}),
      ...(sure ? { confidence: s.confidence } : {}),
    };
  });
  const total = read.lines.reduce((sum, l) => sum + l.qty * (l.rate ?? 0), 0).toFixed(2);
  await saveReadResult(id, { lines, total, gstin: draft.gstin ? undefined : read.gstin, at, count: lines.length });
  logger.info({ event: "invoice.read", id, lines: lines.length }, "invoice.read");
  return getInvoice(id);
}

/** After an upload or a mail: read it without making the person wait. A failure is kept on the draft. */
export function readInBackground(id: string): void {
  if (!readerConfigured()) return;
  void readInvoice(id).catch(() => undefined);
}
