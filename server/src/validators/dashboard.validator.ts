import { z } from "zod";

const limit = (
  max: number,
  fallback: number,
): z.ZodDefault<z.ZodCoercedNumber> =>
  z.coerce.number().int().min(1).max(max).default(fallback);

export const limitQuerySchema = z.object({ limit: limit(20, 4) });

export const pendingRequestsQuerySchema = z.object({
  status: z.literal("pending").default("pending"),
  limit: limit(20, 4),
});

export const inboxQuerySchema = z.object({
  unread: z.enum(["true", "false"]).default("true"),
  limit: limit(100, 3),
});

export const declineSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500).optional(),
});
