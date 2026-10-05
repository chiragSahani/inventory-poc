export type FlagKind = "qty-vs-po" | "rate-vs-cost" | "duplicate";

export interface InvoiceFlag {
  kind: FlagKind;
  /** The line it is about; absent for a flag on the whole invoice. */
  line?: number;
  message: string;
}

interface FlagInput {
  lines: { description: string; partId: string | null; qty: number; rate: number | null }[];
  /** The linked purchase order's lines, when there is one. */
  poLines?: { sku: string; qty: number }[];
  lastCost: ReadonlyMap<string, number>;
  duplicate: boolean;
  names: ReadonlyMap<string, string>;
}

const RATE_TOLERANCE = 0.1;

/** What to look at twice before adding an invoice to stock. These are warnings; none of them blocks. */
export function invoiceFlags(input: FlagInput): InvoiceFlag[] {
  const flags: InvoiceFlag[] = [];
  if (input.duplicate) flags.push({ kind: "duplicate", message: "An invoice with this number from this supplier is already in the system." });
  const ordered = input.poLines ? new Map(input.poLines.map((l) => [l.sku, l.qty])) : null;
  input.lines.forEach((l, line) => {
    if (!l.partId) return;
    const name = input.names.get(l.partId) ?? l.partId;
    if (ordered) {
      const asked = ordered.get(l.partId);
      if (asked === undefined) flags.push({ kind: "qty-vs-po", line, message: `${name} isn't on the purchase order.` });
      else if (asked !== l.qty) flags.push({ kind: "qty-vs-po", line, message: `${name}: the invoice has ${l.qty}, the order has ${asked}.` });
    }
    const last = input.lastCost.get(l.partId);
    if (l.rate !== null && last !== undefined && last > 0 && Math.abs(l.rate - last) / last > RATE_TOLERANCE) {
      const pct = Math.round(((l.rate - last) / last) * 100);
      flags.push({ kind: "rate-vs-cost", line, message: `${name}: the rate is ${pct > 0 ? "up" : "down"} ${Math.abs(pct)}% on the last cost (${last}).` });
    }
  });
  return flags;
}

export interface Amounts {
  taxable: number;
  gst: number;
  total: number;
}

const paise = (n: number): number => Math.round(n * 100) / 100;

export function lineAmounts(l: { qty: number; rate: number | null; gstRate: number | null }): Amounts {
  const taxable = paise(l.qty * (l.rate ?? 0));
  const gst = paise((taxable * (l.gstRate ?? 0)) / 100);
  return { taxable, gst, total: paise(taxable + gst) };
}

export function sumAmounts(all: Amounts[]): Amounts {
  return { taxable: paise(all.reduce((a, x) => a + x.taxable, 0)), gst: paise(all.reduce((a, x) => a + x.gst, 0)), total: paise(all.reduce((a, x) => a + x.total, 0)) };
}
