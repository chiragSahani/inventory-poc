import { recordLabels } from "../lib/business-metrics.js";
import { logger } from "../lib/logger.js";
import { withSpan } from "../lib/telemetry.js";
import { qrMatrix, qrPng, qrSvg } from "../lib/labels/qr.js";
import { qrPlacement } from "../lib/labels/geometry.js";
import { renderLabels } from "../lib/labels/render.js";
import { toLabelPart } from "../mappers/part.mapper.js";
import {
  findPartById,
  findPartsByIds,
  listPartsForLabels,
  markPartsPrinted,
} from "../repositories/part.repository.js";
import { AppError } from "../util/app-error.js";
import type {
  LabelPart,
  LabelPdf,
  LabelSize,
  PrintLabelsInput,
  QrKind,
} from "../types/label.types.js";

const MAX_LABELS = 500;

function fits(sku: string, size: LabelSize): boolean {
  try {
    return qrPlacement(size, qrMatrix(sku).size) !== null;
  } catch {
    return false;
  }
}

function assertFit(parts: LabelPart[], size: LabelSize): void {
  const skus = parts.filter((p) => !fits(p.sku, size)).map((p) => p.sku);
  if (skus.length === 0) return;
  throw new AppError(
    "LABEL_CODE_TOO_LONG",
    400,
    `These part codes are too long to fit on a label: ${skus.join(", ")}.`,
    { skus },
  );
}

async function partsFromSkus(skus: string[]): Promise<LabelPart[]> {
  const unique = [...new Set(skus)];
  const found = new Map(
    (await findPartsByIds(unique)).map((d) => {
      const part = toLabelPart(d);
      return [part.sku, part] as const;
    }),
  );
  const missing = unique.filter((s) => !found.has(s));
  if (missing.length > 0) {
    throw new AppError(
      "UNKNOWN_PARTS",
      400,
      `These part codes were not found: ${missing.join(", ")}.`,
      { missing },
    );
  }
  return unique.map((s) => found.get(s) as LabelPart);
}

async function partsFromFilter(
  filter: "unprinted" | "all",
): Promise<LabelPart[]> {
  const unprinted = filter === "unprinted";
  const docs = await listPartsForLabels(unprinted, MAX_LABELS + 1);
  if (docs.length === 0) {
    throw new AppError(
      "NO_LABELS",
      404,
      unprinted
        ? "Every part already has a label."
        : "There are no parts to print.",
    );
  }
  if (docs.length > MAX_LABELS && !unprinted) {
    throw new AppError(
      "TOO_MANY_LABELS",
      400,
      "That is more than 500 labels. Print up to 500 at a time.",
    );
  }
  return docs.slice(0, MAX_LABELS).map(toLabelPart);
}

async function renderAndMark(
  parts: LabelPart[],
  size: LabelSize,
  mark: boolean,
): Promise<Buffer> {
  assertFit(parts, size);
  const started = process.hrtime.bigint();
  const buffer = await withSpan(
    "labels.render",
    () => renderLabels(parts, size),
    { "app.labels.count": parts.length, "app.labels.size": size },
  );
  const seconds = Number(process.hrtime.bigint() - started) / 1e9;
  if (mark)
    await markPartsPrinted(
      parts.map((p) => p.sku),
      new Date(),
    );
  recordLabels(size, mark, parts.length, seconds);
  logger.info(
    {
      event: "labels.printed",
      count: parts.length,
      size,
      marked: mark,
      durationMs: Math.round(seconds * 1000),
    },
    "labels.printed",
  );
  return buffer;
}

export async function printLabels(input: PrintLabelsInput): Promise<LabelPdf> {
  const parts = input.skus
    ? await partsFromSkus(input.skus)
    : await partsFromFilter(input.filter ?? "unprinted");
  const buffer = await renderAndMark(parts, input.size, input.markPrinted);
  return { buffer, filename: `labels-${input.size}.pdf` };
}

export async function printPartLabel(
  sku: string,
  size: LabelSize,
  preview: boolean,
): Promise<LabelPdf> {
  const doc = await findPartById(sku);
  if (!doc) throw new AppError("NOT_FOUND", 404, "Part not found.");
  const buffer = await renderAndMark([toLabelPart(doc)], size, !preview);
  const safe = sku.replace(/[^A-Za-z0-9._-]/g, "_");
  return { buffer, filename: `${safe}-label.pdf` };
}

export async function partQr(
  sku: string,
  kind: QrKind,
): Promise<string | Buffer> {
  if (!(await findPartById(sku)))
    throw new AppError("NOT_FOUND", 404, "Part not found.");
  return kind === "svg" ? qrSvg(sku) : qrPng(sku);
}

/** Called after the person confirms the labels came out right. Unknown codes are ignored. */
export async function markLabelsPrinted(skus: string[]): Promise<number> {
  const found = await findPartsByIds(skus);
  await markPartsPrinted(
    found.map((p) => p.id as string),
    new Date(),
  );
  logger.info({ event: "labels.confirmed", count: found.length }, "labels.confirmed");
  return found.length;
}
