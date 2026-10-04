import { z } from "zod";

import { dateOnlySchema, objectIdSchema, positiveMoneySchema } from "./common.validator.js";

export const invoiceListQuerySchema = z.object({
  status: z.literal("to-review").optional(),
  type: z.enum(["tax", "proforma"]).optional(),
  supplier: z.string().trim().min(1).max(120).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  q: z.string().trim().max(100).optional(),
});

export const applyInvoiceSchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        description: z.string().trim().min(1, "Describe each line.").max(200),
        partId: z.string().min(1).max(40).nullable(),
        qty: z.number().int().min(1).max(1_000_000),
        rate: positiveMoneySchema("Rate").nullable(),
      }),
    )
    .min(1, "Add at least one line.")
    .max(100),
  replaces: objectIdSchema.optional(),
});

export const uploadInvoiceSchema = z.object({
  body: z.object({
    supplier: z.string().trim().min(1, "Enter the supplier.").max(120),
    invoiceNo: z.string().trim().min(1, "Enter the invoice number.").max(60),
    type: z.enum(["tax", "proforma"]),
  }),
});
