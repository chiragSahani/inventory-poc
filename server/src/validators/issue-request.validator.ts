import { z } from "zod";

import { listPartsQuerySchema } from "./part.validator.js";

export const createIssueRequestSchema = z.strictObject({
  sku: z.string().min(1),
  qty: z.number().int().min(1),
  machine: z.string().min(1).optional(),
  reason: z.string().min(1).optional(),
});

export const listIssueRequestsQuerySchema = listPartsQuerySchema.extend({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

export const decisionSchema = z.strictObject({ approve: z.boolean() });
