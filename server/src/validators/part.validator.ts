import { z } from "zod";

import { objectIdSchema } from "./common.validator.js";

export const createPartSchema = z.strictObject({
  sku: z.string().min(1),
  name: z.string().min(1),
  partNo: z.string().optional(),
  category: z.string().optional(),
  machine: z.string().optional(),
  rack: z.string().optional(),
  leadDays: z.number().int().optional(),
  minStock: z.number().int().optional(),
  lifeDays: z.number().int().optional(),
  criticality: z.enum(["Vital", "Essential", "Desirable"]).optional(),
  tracking: z.enum(["bulk", "serial"]).optional(),
  supplierId: objectIdSchema.optional(),
});

export const setPartSupplierSchema = z.strictObject({
  supplierId: objectIdSchema.nullable(),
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
