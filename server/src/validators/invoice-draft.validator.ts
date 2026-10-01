import { z } from "zod";

import { dateOnlySchema } from "./common.validator.js";
import { listPartsQuerySchema } from "./part.validator.js";
import { gstinSchema } from "./supplier.validator.js";

const rateSchema = z
  .number()
  .positive()
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, {
    message: "Rate can have at most 2 decimal places.",
  });

const lineSchema = z.strictObject({
  description: z.string().trim().min(1),
  sku: z.string().min(1).nullable().optional(),
  qty: z.number().int().min(1),
  rate: rateSchema.nullable().optional(),
});

export const createInvoiceDraftSchema = z.strictObject({
  supplierName: z.string().trim().min(1),
  gstin: gstinSchema.optional(),
  invoiceNo: z.string().trim().min(1),
  invoiceDate: dateOnlySchema.optional(),
  poId: z.string().min(1).optional(),
  lines: z.array(lineSchema).min(1).max(100),
});

export const listInvoiceDraftsQuerySchema = listPartsQuerySchema.extend({
  status: z.enum(["staged", "duplicate", "posted", "rejected"]).optional(),
});

export const matchLineSchema = z.strictObject({
  sku: z.string().min(1).nullable(),
});
