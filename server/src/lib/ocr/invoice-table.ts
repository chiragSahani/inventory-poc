// Turns the text Docling makes from an invoice (markdown, with the item table as a pipe table) into lines.
// Pure: no network, so every layout we meet can be pinned down in a test.

export interface ReadLine {
  description: string;
  qty: number;
  rate: number | null;
  hsn?: string;
  gstRate?: number;
}

export interface ReadInvoice {
  lines: ReadLine[];
  gstin?: string;
}

type Role = "desc" | "hsn" | "qty" | "rate" | "amount" | "gst" | "cgst" | "sgst";

const GST_RATES = new Set([0, 5, 12, 18, 28]);
const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;
const SKIP_ROW = /^(sub\s*-?\s*total|total|grand\s*total|round(ing)?(\s*off)?|freight|transport|packing|discount)\b/i;

const cells = (row: string): string[] => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isDivider = (row: string): boolean => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(row.trim());

function roleOf(header: string): Role | null {
  const h = header.toLowerCase().replace(/[^a-z0-9% ]/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(hsn|sac)\b/.test(h)) return "hsn";
  if (/\bamt\b|amount|taxable|total|value/.test(h) && !/rate|%/.test(h)) return "amount";
  if (/\bcgst\b/.test(h) && !/amt|amount/.test(h)) return "cgst";
  if (/\b(sgst|utgst)\b/.test(h) && !/amt|amount/.test(h)) return "sgst";
  if (/\b(igst|gst|tax)\b/.test(h) && !/amt|amount|value/.test(h)) return "gst";
  if (/\bqty\b|quantity|\bnos\b|\bunits?\b|\bpcs\b/.test(h)) return "qty";
  if (/\brate\b|\bprice\b|\bmrp\b|unit cost/.test(h)) return "rate";
  if (/descr|particular|\bitems?\b|goods|product|material|\bname\b/.test(h)) return "desc";
  return null;
}

function number(text: string | undefined): number | null {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec((text ?? "").replace(/[₹]|rs\.?/gi, ""));
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function gstOf(row: Partial<Record<Role, string>>): number | undefined {
  const single = number(row.gst);
  if (single !== null && GST_RATES.has(single)) return single;
  const split = (number(row.cgst) ?? 0) + (number(row.sgst) ?? 0);
  return split > 0 && GST_RATES.has(split) ? split : undefined;
}

function parseTable(rows: string[]): ReadLine[] {
  const [head, ...body] = rows;
  const roles = cells(head).map(roleOf);
  if (!roles.includes("desc") || !roles.includes("qty")) return [];
  const out: ReadLine[] = [];
  for (const raw of body) {
    const row: Partial<Record<Role, string>> = {};
    cells(raw).forEach((value, i) => {
      const role = roles[i];
      if (role && row[role] === undefined) row[role] = value;
    });
    const description = (row.desc ?? "").replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
    const qty = number(row.qty);
    if (!description || SKIP_ROW.test(description) || qty === null || Math.round(qty) < 1) continue;
    const amount = number(row.amount);
    const rate = number(row.rate) ?? (amount !== null ? Math.round((amount / qty) * 100) / 100 : null);
    const hsn = (row.hsn ?? "").replace(/\D/g, "");
    const gst = gstOf(row);
    out.push({ description, qty: Math.round(qty), rate, ...(hsn ? { hsn } : {}), ...(gst !== undefined ? { gstRate: gst } : {}) });
  }
  return out;
}

/** Finds each pipe table in the markdown and keeps the lines of those that look like an item table. */
export function readInvoiceMarkdown(markdown: string): ReadInvoice {
  const lines: ReadLine[] = [];
  let table: string[] = [];
  const flush = (): void => {
    const rows = table.filter((r) => !isDivider(r));
    if (rows.length > 1) lines.push(...parseTable(rows));
    table = [];
  };
  for (const row of markdown.split(/\r?\n/)) {
    if (row.trim().startsWith("|")) table.push(row);
    else flush();
  }
  flush();
  const gstin = GSTIN.exec(markdown)?.[0];
  return { lines, ...(gstin ? { gstin } : {}) };
}
