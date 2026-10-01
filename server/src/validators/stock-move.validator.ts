import { z } from "zod";

export const recordMoveSchema = z
  .strictObject({
    type: z.enum(["opening", "receive", "return", "adjust"]),
    qty: z.number().int(),
    ref: z.string().min(1).optional(),
  })
  .refine((m) => (m.type === "adjust" ? m.qty !== 0 : m.qty > 0), {
    path: ["qty"],
    message: "Quantity is not valid for this move type.",
  });
