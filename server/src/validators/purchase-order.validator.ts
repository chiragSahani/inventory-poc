import { z } from "zod";

import { dateOnlySchema, objectIdSchema } from "./common.validator.js";
import { listPartsQuerySchema } from "./part.validator.js";

const lineSchema = z.strictObject({
  sku: z.string().min(1),
  qty: z.number().int().min(1),
});

export const createPurchaseOrderSchema = z.strictObject({
  supplierId: objectIdSchema,
  lines: z
    .array(lineSchema)
    .min(1)
    .max(50)
    .refine((l) => new Set(l.map((x) => x.sku)).size === l.length, {
      message: "Each part can appear only once.",
    }),
});

export const listPurchaseOrdersQuerySchema = listPartsQuerySchema.extend({
  stage: z.enum(["draft", "ordered", "transit", "received"]).optional(),
});

export const supplierActionSchema = z
  .strictObject({ expectedOn: dateOnlySchema.optional() })
  .optional();
