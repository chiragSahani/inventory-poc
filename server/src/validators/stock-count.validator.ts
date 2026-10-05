import { z } from "zod";

const scope = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("location"), value: z.string().trim().min(1).max(100) }),
  z.strictObject({ type: z.literal("category"), value: z.string().trim().min(1).max(100) }),
  z.strictObject({ type: z.literal("abc"), value: z.enum(["A", "B", "C"]) }),
  z.strictObject({ type: z.literal("random") }),
]);

export const createCountSchema = z.strictObject({ scope, name: z.string().trim().min(1).max(100).optional() });
export const recordCountSchema = z.strictObject({ counted: z.number().int().min(0).max(1_000_000) });
