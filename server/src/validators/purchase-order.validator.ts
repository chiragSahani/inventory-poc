import { z } from "zod";

import { dateOnlySchema, objectIdSchema, positiveMoneySchema } from "./common.validator.js";
import { listPartsQuerySchema } from "./part.validator.js";

const lineSchema = z.strictObject({
  sku: z.string().min(1),
  qty: z.number().int().min(1),
  rate: positiveMoneySchema("Rate").optional(),
  gstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]).optional(),
});

const linesSchema = z
  .array(lineSchema)
  .min(1)
  .max(50)
  .refine((l) => new Set(l.map((x) => x.sku)).size === l.length, {
    message: "Each part can appear only once.",
  });

export const createPurchaseOrderSchema = z.strictObject({
  supplierId: objectIdSchema.optional(),
  lines: linesSchema,
  // The form sends null for an empty field, same as on edit; on create that just means "not given".
  expectedOn: dateOnlySchema.nullish().transform((v) => v ?? undefined),
  notes: z.string().trim().max(1000).nullish().transform((v) => v || undefined),
});

export const updatePurchaseOrderSchema = z.strictObject({
  supplierId: objectIdSchema.optional(),
  lines: linesSchema,
  expectedOn: dateOnlySchema.nullable().optional(),
  notes: z.string().trim().min(1).max(1000).nullable().optional(),
});

export const receivePurchaseOrderSchema = z.strictObject({
  lines: z
    .array(z.strictObject({ sku: z.string().min(1), qty: z.number().int().min(1).max(1_000_000) }))
    .min(1)
    .max(50),
});

export const fromLowStockSchema = z.strictObject({
  items: z
    .array(z.strictObject({ partId: z.string().min(1), qty: z.number().int().min(1).max(1_000_000), supplierId: objectIdSchema.optional() }))
    .min(1)
    .max(100)
    .refine((l) => new Set(l.map((x) => x.partId)).size === l.length, { message: "Each part can appear only once." }),
});

export const shareQuerySchema = z.object({ format: z.enum(["text", "pdf"]).default("text") });

export const listPurchaseOrdersQuerySchema = listPartsQuerySchema.extend({
  stage: z.enum(["draft", "ordered", "transit", "received"]).optional(),
  status: z.enum(["draft", "sent", "partly", "received", "cancelled", "overdue"]).optional(),
  supplierId: objectIdSchema.optional(),
  q: z.string().trim().max(100).optional().transform((v) => (v ? v : undefined)),
});

export const supplierActionSchema = z
  .strictObject({ expectedOn: dateOnlySchema.optional() })
  .optional();
