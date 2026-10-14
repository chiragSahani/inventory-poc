import { canSeeMoney } from "./auth";
import type { GstRate } from "./parts";
import type { PoBody, PurchaseOrder } from "./purchaseOrders";

// Numbers stay text while the person types.
export interface LineValues {
  key: string;
  sku: string;
  qty: string;
  rate: string;
  gstRate: string;
}

export interface PoValues {
  supplierId: string;
  expectedOn: string;
  notes: string;
  lines: LineValues[];
}

export interface PoErrors {
  supplierId?: string;
  lines?: string;
  /** Per line key. */
  line: Record<string, { sku?: string; qty?: string; rate?: string }>;
}

let counter = 0;
export const newLine = (sku = ""): LineValues => ({ key: `l${++counter}`, sku, qty: "1", rate: "", gstRate: "" });

export const emptyPo = (supplierId = ""): PoValues => ({ supplierId, expectedOn: "", notes: "", lines: [newLine()] });

export const valuesFromPo = (po: PurchaseOrder): PoValues => ({
  supplierId: po.supplierId ?? "",
  expectedOn: po.expectedOn ?? "",
  notes: po.notes ?? "",
  lines: po.lines.map((l) => ({ ...newLine(l.sku), qty: String(l.qty), rate: l.rate === undefined ? "" : String(l.rate), gstRate: l.gstRate === undefined ? "" : String(l.gstRate) })),
});

export function validatePo(v: PoValues, needsVendor = true): PoErrors {
  const errors: PoErrors = { line: {} };
  if (needsVendor && !v.supplierId) errors.supplierId = "Pick the vendor.";
  const seen = new Set<string>();
  for (const l of v.lines) {
    const e: { sku?: string; qty?: string; rate?: string } = {};
    if (!l.sku) e.sku = "Pick a part.";
    else if (seen.has(l.sku)) e.sku = "This part is already on the order.";
    seen.add(l.sku);
    if (!/^[1-9]\d{0,8}$/.test(l.qty.trim())) e.qty = "Enter how many.";
    if (!/^(\d{1,9}(\.\d{1,2})?)?$/.test(l.rate.trim())) e.rate = "Use a number, like 125.50.";
    if (Object.keys(e).length > 0) errors.line[l.key] = e;
  }
  if (v.lines.length === 0) errors.lines = "Add at least one part.";
  return errors;
}

export const hasErrors = (e: PoErrors): boolean => Boolean(e.supplierId || e.lines || Object.keys(e.line).length > 0);

export function poBody(v: PoValues): PoBody {
  const money = canSeeMoney();
  return {
    ...(v.supplierId ? { supplierId: v.supplierId } : {}),
    lines: v.lines.map((l) => ({
      sku: l.sku,
      qty: Number(l.qty),
      ...(money && l.rate.trim() ? { rate: Number(l.rate) } : {}),
      ...(money && l.gstRate ? { gstRate: Number(l.gstRate) as GstRate } : {}),
    })),
    expectedOn: v.expectedOn || null,
    notes: v.notes.trim() || null,
  };
}
