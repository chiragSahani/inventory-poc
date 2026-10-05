import { z } from "zod";

import { objectIdSchema } from "./common.validator.js";
import { gstinSchema } from "./supplier.validator.js";

const name = (label: string): z.ZodString => z.string().trim().min(1, `Enter your ${label}.`).max(60, `Keep your ${label} under 60 characters.`);

// Each part can be sent on its own: the Personal information card sends the names, a preference switch sends one preference.
export const updateProfileSchema = z
  .strictObject({
    firstName: name("first name").optional(),
    lastName: name("last name").optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    jobTitle: z.string().trim().max(80).nullable().optional(),
    preferences: z
      .strictObject({
        numberFormat: z.enum(["indian", "international"]),
        scanMode: z.enum(["issue", "receive"]),
        sound: z.boolean(),
        sidebar: z.enum(["remember", "expanded", "collapsed"]),
        density: z.enum(["comfortable", "compact"]),
      })
      .partial()
      .optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Send at least one field to change." });

export const changePasswordSchema = z.strictObject({
  current: z.string().min(1, "Enter your current password.").max(200),
  next: z.string().min(1, "Enter a new password.").max(200),
});

export const notificationsSchema = z.strictObject({
  inApp: z
    .strictObject({
      request_created: z.boolean(),
      low_stock: z.boolean(),
      out_of_stock: z.boolean(),
      invoice_arrived: z.boolean(),
      po_overdue: z.boolean(),
      request_decided: z.boolean(),
    })
    .partial()
    .optional(),
  dailySummary: z.enum(["off", "08:00", "18:00"]).optional(),
});

export const deleteAccountSchema = z.strictObject({
  confirm: z.literal("DELETE", { error: "Type DELETE to confirm." }),
});

export const transferAdminSchema = z.strictObject({
  userId: objectIdSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const storeSettingsSchema = z.strictObject({
  name: z.string().trim().min(1, "Enter the store name.").max(120),
  gstin: gstinSchema.nullable().optional(),
  address: z.string().trim().max(400).nullable().optional(),
  deadStockDays: z.number().int().min(1).max(3650),
  serviceLevel: z.number().int().min(50).max(99),
});
