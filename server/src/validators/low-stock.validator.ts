import { z } from "zod";

export const lowStockQuerySchema = z.object({
  status: z.enum(["to-order", "ordered"]).default("to-order"),
});

export const placeOrdersSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        partId: z.string().min(1).max(40),
        qty: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1, "Pick at least one part.")
    .max(100)
    .refine(
      (items) => new Set(items.map((i) => i.partId)).size === items.length,
      "Each part can only be listed once.",
    ),
});
