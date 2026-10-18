import { canSeeMoney } from "./auth";
import { DEPARTMENTS } from "./departments";

export type FieldKey = "name" | "qty" | "partNo" | "department" | "category" | "rack" | "minStock" | "code" | "tracking" | "vendors" | "price";

export interface Field {
  key: FieldKey;
  label: string;
  required: boolean;
  rule: string;
  example: string;
}

// The order here is the order of the Match columns step and of the template.
const ALL_FIELDS: readonly Field[] = [
  { key: "name", label: "Part name", required: true, rule: "Required", example: "Ball bearing 6205" },
  { key: "partNo", label: "Part number", required: false, rule: "Optional", example: "BRG-6205" },
  { key: "department", label: "Department", required: false, rule: `Optional: one of ${DEPARTMENTS.join(", ")}`, example: "Loom" },
  { key: "category", label: "Category", required: false, rule: "Optional", example: "Bearings" },
  { key: "rack", label: "Rack", required: false, rule: "Optional", example: "R2-B4" },
  { key: "qty", label: "Quantity on hand", required: true, rule: "Required, a whole number", example: "12" },
  { key: "minStock", label: "Reorder at", required: false, rule: "Optional, default 0", example: "4" },
  { key: "tracking", label: "Part size", required: false, rule: "Optional: Small or Big, default Small", example: "Small" },
  { key: "vendors", label: "Vendors", required: false, rule: "Optional: names set up under Vendors, separated by commas", example: "Lohia Corp, Porwal Tech Corp" },
  { key: "price", label: "Price (₹)", required: false, rule: "Optional: what one piece cost, in rupees. Fills a part's price only if it has none", example: "450" },
  { key: "code", label: "Code", required: false, rule: "Optional, made for you if empty", example: "SP-0142" },
];

// Prices are the owner's to set, so nobody else is offered the column.
export const importFields = (): readonly Field[] => (canSeeMoney() ? ALL_FIELDS : ALL_FIELDS.filter((f) => f.key !== "price"));

export type Mapping = Record<FieldKey, number | null>;

const norm = (header: string): string => header.toLowerCase().replace(/[^a-z]/g, "");
const has = (h: string, ...parts: string[]): boolean => parts.some((p) => h.includes(p));

const isSkipped = (h: string): boolean => h === "" || h.startsWith("sr") || h === "sno" || h === "slno" || h.includes("serial");

// Most specific first, so "Part number" is never taken as the name and "Item code" is never a part number.
const RULES: [FieldKey, (h: string) => boolean][] = [
  ["partNo", (h) => (has(h, "part", "mfr", "manufacturer") && has(h, "no", "num")) || h === "pn"],
  ["code", (h) => h === "code" || has(h, "partcode", "itemcode", "sku", "barcode")],
  ["minStock", (h) => has(h, "reorder", "minstock", "minimum", "minqty") || h === "min"],
  ["qty", (h) => has(h, "quantity", "qty", "onhand", "stock", "balance", "count")],
  ["tracking", (h) => has(h, "partsize", "size", "tracking", "bigsmall")],
  ["vendors", (h) => has(h, "vendor", "supplier")],
  ["price", (h) => has(h, "price", "rate", "cost", "mrp")],
  ["department", (h) => has(h, "depart", "dept")],
  ["category", (h) => has(h, "categor", "group") || h === "type"],
  ["rack", (h) => has(h, "rack", "bin", "shelf", "location")],
  ["name", (h) => has(h, "name", "description") || h === "item" || h === "part"],
];

/** Guesses which column holds each field from the header names. Each column is used once. */
export function autoMatch(headers: string[]): Mapping {
  const mapping: Mapping = { name: null, qty: null, partNo: null, department: null, category: null, rack: null, minStock: null, code: null, tracking: null, vendors: null, price: null };
  const used = new Set<number>();
  const offered = new Set(importFields().map((f) => f.key));
  for (const [key, test] of RULES) {
    if (!offered.has(key)) continue;
    const index = headers.findIndex((header, i) => !used.has(i) && !isSkipped(norm(header)) && test(norm(header)));
    if (index === -1) continue;
    mapping[key] = index;
    used.add(index);
  }
  return mapping;
}

export const missingRequired = (mapping: Mapping): Field[] => ALL_FIELDS.filter((f) => f.required && mapping[f.key] === null);

/** Column letters like Excel: 0 is A, 26 is AA. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
