import { z } from "zod";

const limit = (
  max: number,
  fallback: number,
): z.ZodDefault<z.ZodCoercedNumber> =>
  z.coerce.number().int().min(1).max(max).default(fallback);

export const limitQuerySchema = z.object({ limit: limit(20, 4) });

// New parameters are additive: with none of them this is still "the four oldest pending requests".
export const requestsQuerySchema = z.object({
  status: z.enum(["pending", "approved", "declined", "all"]).default("pending"),
  q: z.string().trim().max(100).optional(),
  mechanic: z.string().trim().max(100).optional(),
  sort: z.enum(["oldest", "newest", "mechanic", "part"]).default("oldest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: limit(100, 4),
});

export const inboxQuerySchema = z.object({
  unread: z.enum(["true", "false"]).default("true"),
  limit: limit(100, 3),
});

export const declineSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500).optional(),
});

// Recent movements for the dashboard (admin, manager), or "by=me&since=today": what the signed-in
// person did today, for the Scan screen. The dashboard form keeps its small limit.
export const movementsQuerySchema = z
  .object({
    by: z.literal("me").optional(),
    since: z.literal("today").optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .refine((q) => (q.by === undefined) === (q.since === undefined), {
    message: "Use by=me and since=today together.",
    path: ["by"],
  })
  .refine((q) => q.by !== undefined || (q.limit ?? 3) <= 20, {
    message: "limit can be at most 20.",
    path: ["limit"],
  });
