import type {
  BulkField,
  BulkFieldMap,
  BulkProblem,
  BulkRowData,
  Cell,
} from "../../types/parts-bulk.types.js";
import { DEPARTMENTS } from "../departments.js";
import { cleanText, displayCell, letterOf, parseAmount, parseWhole } from "./cell-parse.js";

const MAX_TEXT = 200;
const MAX_QTY = 1_000_000;
const MAX_PRICE = 99_999_999.99;
export const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;

export const LABELS: Record<BulkField, string> = {
  name: "Part name",
  code: "Code",
  partNo: "Part number",
  category: "Category",
  department: "Department",
  rack: "Rack",
  qty: "Quantity",
  minStock: "Reorder at",
  tracking: "Part size",
  vendors: "Vendors",
  price: "Price",
};

export interface ParsedBulkRow {
  data: BulkRowData;
  problems: BulkProblem[];
}

const cellOf = (
  cells: Cell[],
  fields: BulkFieldMap,
  f: BulkField,
): Cell | undefined => {
  const index = fields[f];
  return index === undefined ? undefined : cells[index];
};

export const isBlankBulkRow = (cells: Cell[], fields: BulkFieldMap): boolean =>
  Object.values(fields).every((i) => cleanText(cells[i]) === null);

class Collector {
  readonly problems: BulkProblem[] = [];
  constructor(private readonly row: number) {}
  add(field: BulkField, message: string, fix: string): void {
    this.problems.push({ row: this.row, field, message, fix });
  }
}

function text(
  cells: Cell[],
  fields: BulkFieldMap,
  f: BulkField,
  out: Collector,
): string | undefined {
  const t = cleanText(cellOf(cells, fields, f));
  if (t === null) return undefined;
  if (t.length <= MAX_TEXT) return t;
  out.add(
    f,
    `${LABELS[f]} is longer than ${MAX_TEXT} characters.`,
    "Shorten it.",
  );
  return undefined;
}

function whole(
  cells: Cell[],
  fields: BulkFieldMap,
  f: "qty" | "minStock",
  max: number,
  out: Collector,
): number | undefined {
  const raw = cellOf(cells, fields, f);
  const parsed = parseWhole(raw, max);
  if (parsed.kind === "ok") return parsed.value;
  if (parsed.kind === "bad") {
    out.add(
      f,
      `${LABELS[f]} must be a whole number. Found "${displayCell(raw)}".`,
      "Write a whole number, like 10.",
    );
  }
  if (parsed.kind === "blank" && f === "qty")
    out.add(f, "Quantity is missing.", "Write 0 if there is none.");
  return undefined;
}

export function parseBulkRow(
  row: number,
  cells: Cell[],
  fields: BulkFieldMap,
): ParsedBulkRow {
  const out = new Collector(row);
  const data: BulkRowData = {};
  const name = text(cells, fields, "name", out);
  if (name !== undefined) data.name = name;
  else if (cleanText(cellOf(cells, fields, "name")) === null) {
    const column =
      fields.name === undefined ? "" : ` in column ${letterOf(fields.name)}`;
    out.add("name", "Part name is missing.", `Add a name${column}.`);
  }
  const code = text(cells, fields, "code", out);
  if (code !== undefined && !CODE_RE.test(code)) {
    out.add(
      "code",
      `Code ${code} can only use letters, numbers, dot, dash and underscore, up to 20.`,
      "Change it or leave it empty.",
    );
  } else if (code !== undefined) data.code = code;
  for (const f of ["partNo", "category", "rack"] as const) {
    const value = text(cells, fields, f, out);
    if (value !== undefined) data[f] = value;
  }
  const dept = cleanText(cellOf(cells, fields, "department"));
  if (dept !== null) {
    const match = DEPARTMENTS.find((d) => d.toLowerCase() === dept.toLowerCase());
    if (match) data.department = match;
    else out.add("department", `Department "${dept}" is not on the list.`, `Write one of: ${DEPARTMENTS.join(", ")}.`);
  }
  const qty = whole(cells, fields, "qty", MAX_QTY, out);
  if (qty !== undefined) data.qty = qty;
  const minStock = whole(cells, fields, "minStock", MAX_QTY, out);
  if (minStock !== undefined) data.minStock = minStock;
  const rawPrice = cellOf(cells, fields, "price");
  const price = parseAmount(rawPrice);
  if (price.kind === "bad" || (price.kind === "ok" && price.value > MAX_PRICE)) {
    out.add("price", `Price must be an amount in rupees. Found "${displayCell(rawPrice)}".`, "Write a number, like 450 or 450.50.");
  } else if (price.kind === "ok") {
    const rupees = Math.round(price.value * 100) / 100;
    if (rupees > 0) data.price = rupees;
    else out.add("price", "Price must be more than 0.", "Write what one piece cost, like 450.");
  }
  const vendors = text(cells, fields, "vendors", out);
  if (vendors !== undefined) data.vendors = vendors.split(/[,;/]/).map((v) => v.trim()).filter((v) => v !== "");
  const size = cleanText(cellOf(cells, fields, "tracking"));
  if (size !== null) {
    if (/^(big|large|serial|individual|piece)/i.test(size)) data.tracking = "serial";
    else if (/^(small|bulk|box|bin)/i.test(size)) data.tracking = "bulk";
    else out.add("tracking", `Part size "${size}" is not Small or Big.`, "Write Small (one label for the box) or Big (a label on each piece).");
  }
  return { data, problems: out.problems };
}
