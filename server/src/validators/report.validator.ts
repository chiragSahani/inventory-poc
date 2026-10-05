import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-04-01.");

export const reportQuerySchema = z
  .strictObject({
    period: z.enum(["month", "last-month", "quarter", "year", "custom"]).optional(),
    from: day.optional(),
    to: day.optional(),
    by: z.enum(["part", "category", "machine", "mechanic"]).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    cls: z.enum(["dead", "slow"]).optional(),
    type: z.enum(["opening", "receive", "issue", "return", "adjust", "reversal", "count", "transfer"]).optional(),
    sku: z.string().trim().min(1).max(100).optional(),
    format: z.enum(["csv", "xlsx", "pdf"]).optional(),
  })
  .superRefine((q, ctx) => {
    if (q.period !== "custom") return;
    if (!q.from || !q.to) ctx.addIssue({ code: "custom", message: "Pick both dates.", path: ["from"] });
    else if (q.from > q.to) ctx.addIssue({ code: "custom", message: "The first date comes after the last one.", path: ["from"] });
  });

export type ReportQuery = z.infer<typeof reportQuerySchema>;
