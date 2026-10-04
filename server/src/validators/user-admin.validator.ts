import { z } from "zod";

import { emailField } from "./auth.validator.js";

const staffRole = z.enum(["manager", "store"]);

export const directoryQuerySchema = z.object({
  role: z.enum(["manager", "store", "mechanic"]).optional(),
  q: z.string().trim().max(100).optional(),
  status: z.literal("active").optional(),
});

export const pickerQuerySchema = z.object({
  role: z.literal("mechanic"),
  status: z.literal("active").optional(),
});

export const inviteSchema = z.strictObject({
  name: z.string().trim().min(1, "Enter their full name.").max(80),
  email: emailField,
  role: staffRole,
});

export const patchUserSchema = z
  .strictObject({
    role: staffRole.optional(),
    disabled: z.boolean().optional(),
  })
  .refine((b) => b.role !== undefined || b.disabled !== undefined, {
    message: "Send a role or disabled.",
  });

export const acceptInviteSchema = z.strictObject({
  token: z.string().min(20).max(100),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
});
