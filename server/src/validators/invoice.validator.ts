import { z } from "zod";

import { dateOnlySchema, objectIdSchema, positiveMoneySchema } from "./common.validator.js";

export const invoiceListQuerySchema = z.object({
  status: z.literal("to-review").optional(),
  type: z.enum(["tax", "proforma"]).optional(),
  supplier: z.string().trim().min(1).max(120).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  q: z.string().trim().max(100).optional(),
  po: z.string().trim().max(20).optional(),
});

export const applyInvoiceSchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        description: z.string().trim().min(1, "Describe each line.").max(200),
        partId: z.string().min(1).max(40).nullable(),
        qty: z.number().int().min(1).max(1_000_000),
        rate: positiveMoneySchema("Rate").nullable(),
        hsn: z.string().regex(/^\d{4,8}$/, "HSN code is 4 to 8 digits.").nullable().optional(),
        gstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]).nullable().optional(),
        confidence: z.number().int().min(0).max(100).nullable().optional(),
      }),
    )
    .min(1, "Add at least one line.")
    .max(100),
  replaces: objectIdSchema.optional(),
  poIds: z.array(z.string().regex(/^PO-\d+$/, "Pick a purchase order from the list.")).max(10).optional(),
});

const checkLines = applyInvoiceSchema.shape.lines.element.extend({ description: z.string().max(200) });

export const checkInvoiceSchema = z.strictObject({
  lines: z.array(checkLines).max(100),
  poIds: z.array(z.string().regex(/^PO-\d+$/)).max(10).optional(),
});

export const suggestSchema = z.strictObject({ descriptions: z.array(z.string().max(200)).min(1).max(100) });

export const uploadInvoiceSchema = z.object({
  body: z.object({
    supplier: z.string().trim().min(1, "Enter the supplier.").max(120),
    invoiceNo: z.string().trim().min(1, "Enter the invoice number.").max(60),
    type: z.enum(["tax", "proforma"]),
  }),
});

export const readInvoiceSchema = z.strictObject({ replace: z.boolean().optional() });
