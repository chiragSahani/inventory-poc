import { z } from "zod";

import { objectIdSchema, positiveMoneySchema } from "./common.validator.js";

const text200 = z.string().trim().min(1).max(200);
const leadDays = z.number().int().min(0).max(365);
const minStock = z.number().int().min(0).max(1_000_000);
const lifeDays = z.number().int().min(0).max(100_000);
const criticality = z.enum(["Vital", "Essential", "Desirable"]);
const tracking = z.enum(["bulk", "serial"]);

const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;

export const createPartSchema = z.strictObject({
  sku: z
    .string()
    .regex(
      SKU_RE,
      "Part code can use letters, numbers, dot, dash and underscore, up to 20 characters.",
    )
    .optional(),
  name: text200,
  partNo: text200.optional(),
  category: text200.optional(),
  machine: text200.optional(),
  rack: text200.optional(),
  leadDays: leadDays.optional(),
  minStock: minStock.optional(),
  lifeDays: lifeDays.optional(),
  criticality: criticality.optional(),
  tracking: tracking.optional(),
  supplierId: objectIdSchema.optional(),
  openingStock: z.number().int().min(0).max(1_000_000).default(0),
});

function clearable(label: string): z.ZodNullable<z.ZodString> {
  return z
    .string()
    .trim()
    .min(1, `${label} can't be empty; send null to clear it.`)
    .max(200)
    .nullable();
}

export const updatePartSchema = z
  .strictObject({
    name: text200.optional(),
    partNo: clearable("Part number").optional(),
    category: clearable("Category").optional(),
    machine: clearable("Machine").optional(),
    rack: clearable("Rack").optional(),
    leadDays: leadDays.nullable().optional(),
    minStock: minStock.nullable().optional(),
    lifeDays: lifeDays.nullable().optional(),
    criticality: criticality.nullable().optional(),
    tracking: tracking.optional(),
    supplierId: objectIdSchema.nullable().optional(),
    price: positiveMoneySchema("Price").optional(),
    sku: z.never({ error: "The part code can't be changed." }).optional(),
    onHand: z
      .never({ error: "Stock can't be set here. Record a stock move instead." })
      .optional(),
    printedAt: z
      .never({ error: "This is set when labels are printed." })
      .optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Send at least one field to change.",
  });

export const partSearchQuerySchema = z.object({
  q: z
    .string()
    .refine((v) => !/\p{Cc}/u.test(v), {
      message: "Search text has characters that can't be used.",
    })
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  ids: z
    .string()
    .max(7000)
    .transform((v) => v.split(",").filter((id) => id !== ""))
    .pipe(z.array(z.string().max(64)).max(100, "Ask for up to 100 codes at a time."))
    .optional(),
  filter: z
    .enum(["all", "unprinted", "low", "out"], {
      error: "Use filter=all, unprinted, low or out.",
    })
    .default("all"),
  category: z.string().trim().min(1).max(200).optional(),
  sort: z
    .enum(["name", "code", "category", "onHand", "stock", "label"], {
      error: "Use sort=name, code, category, onHand, stock or label.",
    })
    .default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listPartsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const FIELD_INDEX = z.number().int().min(0).max(49);

export const columnMappingSchema = z.strictObject({
  headerRow: z.number().int().min(1).max(10),
  fields: z
    .strictObject({
      name: FIELD_INDEX,
      partNo: FIELD_INDEX.optional(),
      qty: FIELD_INDEX.optional(),
      category: FIELD_INDEX.optional(),
      machine: FIELD_INDEX.optional(),
      rack: FIELD_INDEX.optional(),
      supplier: FIELD_INDEX.optional(),
      price: FIELD_INDEX.optional(),
      leadDays: FIELD_INDEX.optional(),
      minStock: FIELD_INDEX.optional(),
      lifeDays: FIELD_INDEX.optional(),
      criticality: FIELD_INDEX.optional(),
      tracking: FIELD_INDEX.optional(),
    })
    .refine(
      (f) => {
        const used = Object.values(f);
        return new Set(used).size === used.length;
      },
      { message: "Each field needs its own column." },
    ),
});

const mappingText = z
  .string()
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Mapping could not be read." });
      return z.NEVER;
    }
  })
  .pipe(columnMappingSchema);

export const importPartsSchema = z
  .strictObject({
    query: z.strictObject({
      mode: z.enum(["preview", "commit"], {
        error: "Use mode=preview or mode=commit.",
      }),
    }),
    body: z.strictObject({ mapping: mappingText.optional() }),
  })
  .refine((v) => v.query.mode === "preview" || v.body.mapping !== undefined, {
    message: "Mapping is required to commit.",
    path: ["body", "mapping"],
  });
