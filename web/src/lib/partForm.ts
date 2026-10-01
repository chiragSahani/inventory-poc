import { z } from "zod";
import type { CreatePartBody, Criticality, Part, Tracking, UpdatePartBody } from "./parts";

export type Mode = "add" | "edit";

// Every field is text while the person types; numbers are parsed when the form is sent.
export interface FormValues {
  name: string;
  partNo: string;
  openingStock: string;
  category: string;
  machine: string;
  rack: string;
  price: string;
  leadDays: string;
  minStock: string;
  lifeDays: string;
  criticality: Criticality | "";
  tracking: Tracking | "";
}

export type FormErrors = Partial<Record<keyof FormValues, string>>;

export const emptyValues: FormValues = {
  name: "",
  partNo: "",
  openingStock: "",
  category: "",
  machine: "",
  rack: "",
  price: "",
  leadDays: "",
  minStock: "",
  lifeDays: "",
  criticality: "",
  tracking: "bulk",
};

const text = z.string().trim().max(200, "Keep this under 200 characters.");
const wholeNumber = z
  .string()
  .trim()
  .regex(/^(\d{1,9})?$/, "Use a whole number, like 12.");
const money = z
  .string()
  .trim()
  .regex(/^(\d{1,9}(\.\d{1,2})?)?$/, "Use a number, like 125.50.");

const baseShape = {
  name: z.string().trim().min(1, "Enter the part name.").max(200, "Keep this under 200 characters."),
  partNo: text,
  category: text,
  machine: text,
  rack: text,
  price: money,
  leadDays: wholeNumber,
  minStock: wholeNumber,
  lifeDays: wholeNumber,
  criticality: z.enum(["Vital", "Essential", "Desirable", ""]),
  tracking: z.enum(["bulk", "serial", ""]),
};

const addSchema = z.object({
  ...baseShape,
  openingStock: z
    .string()
    .trim()
    .regex(/^\d{1,9}$/, "Enter the opening stock as a whole number. Use 0 if there is none."),
});
const editSchema = z.object({ ...baseShape, openingStock: z.string() });

export function validate(values: FormValues, mode: Mode): FormErrors {
  const result = (mode === "add" ? addSchema : editSchema).safeParse(values);
  if (result.success) return {};
  const errors: FormErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof FormValues;
    errors[key] ??= issue.message;
  }
  return errors;
}

export function valuesFromPart(part: Part): FormValues {
  const s = (v: string | number | null | undefined): string =>
    v === null || v === undefined ? "" : String(v);
  return {
    name: part.name,
    partNo: s(part.partNo),
    openingStock: "",
    category: s(part.category),
    machine: s(part.machine),
    rack: s(part.rack),
    price: s(part.price),
    leadDays: s(part.leadDays),
    minStock: s(part.minStock),
    lifeDays: s(part.lifeDays),
    criticality: part.criticality ?? "",
    tracking: part.tracking ?? "",
  };
}

type Parsed = Omit<CreatePartBody, "openingStock">;

function parse(values: FormValues): Parsed {
  const out: Parsed = { name: values.name.trim() };
  const str = (v: string): string | undefined => v.trim() || undefined;
  const num = (v: string): number | undefined => (v.trim() === "" ? undefined : Number(v));
  const fields: Omit<Parsed, "name"> = {
    partNo: str(values.partNo),
    category: str(values.category),
    machine: str(values.machine),
    rack: str(values.rack),
    price: num(values.price),
    leadDays: num(values.leadDays),
    minStock: num(values.minStock),
    lifeDays: num(values.lifeDays),
    criticality: values.criticality || undefined,
    tracking: values.tracking || undefined,
  };
  return { ...out, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) };
}

export function createBody(values: FormValues): CreatePartBody {
  return { ...parse(values), openingStock: Number(values.openingStock) };
}

// Only fields that changed. A field the person emptied is sent as null so it is cleared.
export function changedBody(initial: FormValues, values: FormValues): UpdatePartBody {
  const before = parse(initial) as Record<string, unknown>;
  const after = parse(values) as Record<string, unknown>;
  const body: Record<string, unknown> = {};
  for (const key of Object.keys(emptyValues)) {
    if (key === "openingStock") continue;
    if (before[key] === after[key]) continue;
    body[key] = after[key] ?? null;
  }
  return body as UpdatePartBody;
}
