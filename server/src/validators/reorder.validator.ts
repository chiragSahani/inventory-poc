import { z } from "zod";

export const createReorderSchema = z.strictObject({
  sku: z.string().min(1),
  qty: z.number().int().min(1).max(1_000_000).optional(),
  note: z.string().trim().min(1).max(500).optional(),
});

export const listReordersQuerySchema = z.object({
  status: z.enum(["open", "ordered", "dismissed", "received"]).default("open"),
});

export const patchReorderSchema = z.strictObject({
  status: z.enum(["ordered", "dismissed"]),
});
