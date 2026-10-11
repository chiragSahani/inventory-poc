import { z } from "zod";

import { listPartsQuerySchema } from "./part.validator.js";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Choose from the list.");

export const createIssueRequestSchema = z
  .strictObject({
  sku: z.string().min(1),
  qty: z.number().int().min(1),
  machine: z.string().min(1).optional(),
  requestedByName: z.string().trim().min(1).max(100).optional(),
  reason: z.string().min(1).optional(),
  kind: z.enum(["issue", "receive"]).optional(),
  ref: z.string().regex(/^PO-\d+$/, "Use an order number like PO-0007.").optional(),
  customerId: objectId.optional(),
  supplierId: objectId.optional(),
  })
  .refine((b) => b.kind === "receive" || b.customerId !== undefined, {
    message: "Choose the customer this is for.",
    path: ["customerId"],
  });

export const listIssueRequestsQuerySchema = listPartsQuerySchema.extend({
  status: z.enum(["pending", "approved", "rejected", "cancelled"]).optional(),
});

export const decisionSchema = z.strictObject({ approve: z.boolean() });
