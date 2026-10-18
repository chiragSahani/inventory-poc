import { z } from "zod";
import { canSeeMoney } from "./auth";
import type { Department } from "./departments";
import type { CreatePartBody, Criticality, GstRate, Part, Tracking, Unit, UpdatePartBody } from "./parts";

export const NEW_CATEGORY = "__new__";
export const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;
export const MAX_IMAGES = 5;
export const UNITS: readonly Unit[] = ["pcs", "set", "litre", "metre", "kg"];
export const GST_RATES: readonly GstRate[] = [0, 5, 12, 18, 28];

// Every number is text while the person types; it is parsed when the form is sent.
export interface PartValues {
  name: string;
  partNo: string;
  brand: string;
  description: string;
  /** "" for none, otherwise one of the six. */
  department: Department | "";
  /** "" for none, NEW_CATEGORY while a new name is typed, otherwise an existing category. */
  category: string;
  newCategory: string;
  subCategory: string;
  machine: string;
  compatible: string[];
  hsn: string;
  gstRate: string;
  lifeDays: string;
  criticality: Criticality | "";
  openingStock: string;
  unit: Unit;
  packSize: string;
  minStock: string;
  maxStock: string;
  rack: string;
  bin: string;
  tracking: Tracking;
  imageIds: string[];
  supplierId: string;
  supplierPartNo: string;
  price: string;
  leadDays: string;
  moq: string;
  code: string;
}

export type PartErrors = Partial<Record<keyof PartValues, string>>;

export const emptyValues: PartValues = {
  name: "", partNo: "", brand: "", description: "", department: "", category: "", newCategory: "", subCategory: "", machine: "",
  compatible: [], hsn: "", gstRate: "", lifeDays: "", criticality: "", openingStock: "0", unit: "pcs", packSize: "",
  minStock: "", maxStock: "", rack: "", bin: "", tracking: "bulk", imageIds: [], supplierId: "", supplierPartNo: "",
  price: "", leadDays: "", moq: "", code: "",
};

const whole = z.string().trim().regex(/^(\d{1,9})?$/, "Use a whole number, like 12.");
const short = z.string().trim().max(200, "Keep this under 200 characters.");

const shape = z.object({
  name: z.string().trim().min(1, "Enter the part name.").max(200, "Keep this under 200 characters."),
  partNo: short,
  brand: short,
  description: z.string().trim().max(2000, "Keep this under 2000 characters."),
  newCategory: short,
  subCategory: short,
  machine: short,
  hsn: z.string().trim().regex(/^(\d{4,8})?$/, "HSN code is 4 to 8 digits."),
  lifeDays: whole,
  openingStock: z.string().trim().regex(/^\d{1,9}$/, "Enter the opening quantity. Use 0 if there is none."),
  packSize: whole,
  minStock: whole,
  maxStock: whole,
  rack: short,
  bin: short,
  supplierPartNo: short,
  price: z.string().trim().regex(/^(\d{1,9}(\.\d{1,2})?)?$/, "Use a number, like 125.50."),
  leadDays: whole,
  moq: whole,
});

export const categoryOf = (v: PartValues): string => (v.category === NEW_CATEGORY ? v.newCategory.trim() : v.category);

/** `taken` is the answer of the live check on the code: true when another part already uses it. */
export function validate(v: PartValues, mode: "add" | "edit", taken: boolean): PartErrors {
  const errors: PartErrors = {};
  const found = shape.safeParse(v);
  if (!found.success) {
    for (const issue of found.error.issues) {
      const key = issue.path[0] as keyof PartValues;
      errors[key] ??= issue.message;
    }
  }
  if (mode === "edit") delete errors.openingStock;
  if (v.category === NEW_CATEGORY && v.newCategory.trim() === "") errors.newCategory = "Enter the new category, or pick one from the list.";
  const min = Number(v.minStock);
  const max = Number(v.maxStock);
  if (!errors.maxStock && v.maxStock.trim() !== "" && v.minStock.trim() !== "" && max < min) errors.maxStock = "The most you keep can't be below the reorder level.";
  if (mode === "add") {
    const code = v.code.trim();
    if (code === "") errors.code = "Enter a code.";
    else if (!CODE_RE.test(code)) errors.code = "Use letters, numbers, dot, dash or underscore, up to 20 characters.";
    else if (taken) errors.code = `Code ${code} is used by another part.`;
  }
  return errors;
}

const text = (v: string | number | null | undefined): string => (v === null || v === undefined ? "" : String(v));

export function valuesFromPart(part: Part): PartValues {
  return {
    name: part.name,
    partNo: text(part.partNo),
    brand: text(part.brand),
    description: text(part.description),
    department: part.department ?? "",
    category: text(part.category),
    newCategory: "",
    subCategory: text(part.subCategory),
    machine: text(part.machine),
    compatible: part.compatible ?? [],
    hsn: text(part.hsn),
    gstRate: text(part.gstRate),
    lifeDays: text(part.lifeDays),
    criticality: part.criticality ?? "",
    openingStock: "0",
    unit: part.unit ?? "pcs",
    packSize: text(part.packSize),
    minStock: text(part.minStock),
    maxStock: text(part.maxStock),
    rack: text(part.rack),
    bin: text(part.bin),
    tracking: part.tracking ?? "bulk",
    imageIds: part.imageIds ?? [],
    supplierId: text(part.supplierId),
    supplierPartNo: text(part.supplierPartNo),
    price: text(part.price),
    leadDays: text(part.leadDays),
    moq: text(part.moq),
    code: part.sku,
  };
}

type Fields = Omit<CreatePartBody, "name" | "openingStock" | "sku">;

function parse(v: PartValues): Fields {
  const str = (s: string): string | undefined => s.trim() || undefined;
  const num = (s: string): number | undefined => (s.trim() === "" ? undefined : Number(s));
  const fields: Record<string, unknown> = {
    partNo: str(v.partNo),
    brand: str(v.brand),
    description: str(v.description),
    department: v.department || undefined,
    category: str(categoryOf(v)),
    subCategory: str(v.subCategory),
    machine: str(v.machine),
    compatible: v.compatible.length > 0 ? v.compatible : undefined,
    hsn: str(v.hsn),
    gstRate: num(v.gstRate),
    lifeDays: num(v.lifeDays),
    criticality: v.criticality || undefined,
    unit: v.unit,
    packSize: num(v.packSize),
    minStock: num(v.minStock),
    maxStock: num(v.maxStock),
    rack: str(v.rack),
    bin: str(v.bin),
    tracking: v.tracking,
    imageIds: v.imageIds.length > 0 ? v.imageIds : undefined,
    supplierId: str(v.supplierId),
    supplierPartNo: str(v.supplierPartNo),
    price: canSeeMoney() ? num(v.price) : undefined,
    leadDays: num(v.leadDays),
    moq: num(v.moq),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, x]) => x !== undefined)) as Fields;
}

export function createBody(v: PartValues, suggested: string): CreatePartBody {
  const code = v.code.trim();
  return {
    name: v.name.trim(),
    ...parse(v),
    openingStock: Number(v.openingStock),
    ...(code !== suggested ? { sku: code } : {}),
  };
}

// Only the fields that changed. One the person emptied is sent as null so it is cleared.
export function changedBody(initial: PartValues, v: PartValues): UpdatePartBody {
  const before: Record<string, unknown> = { name: initial.name.trim(), ...parse(initial) };
  const after: Record<string, unknown> = { name: v.name.trim(), ...parse(v) };
  const body: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    if (key === "price" && after.price === undefined) continue; // a price can be changed, not removed
    body[key] = after[key] ?? null;
  }
  return body as UpdatePartBody;
}

export const isDirty = (initial: PartValues, v: PartValues): boolean => JSON.stringify(initial) !== JSON.stringify(v);

const DRAFT_KEY = "part-draft";

/** A draft is kept in this browser until the part is added or the draft is thrown away. */
export function loadDraft(): PartValues | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? ({ ...emptyValues, ...(JSON.parse(raw) as Partial<PartValues>) }) : null;
  } catch {
    return null;
  }
}

export function saveDraft(v: PartValues): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(v));
  } catch {
    // Storage can be full or blocked; the form still works, it just isn't kept.
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}
