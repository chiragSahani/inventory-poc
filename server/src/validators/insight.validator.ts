import { z } from "zod";

export const dashboardQuerySchema = z.object({
  period: z.enum(["week", "month", "quarter"]).default("month"),
  category: z.string().trim().min(1).max(80).optional(),
  mechanic: z.string().trim().min(1).max(80).optional(),
  machine: z.string().trim().min(1).max(80).optional(),
});
