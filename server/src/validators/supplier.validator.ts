import { z } from "zod";

import { listPartsQuerySchema } from "./part.validator.js";

const WA_PHONE_RE = /^[1-9]\d{7,14}$/;

export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
    "GSTIN should be 15 characters, like 27ABCDE1234F1Z5.",
  );

const waPhoneSchema = z
  .string()
  .transform((s) => s.replace(/\D/g, ""))
  .pipe(z.string().regex(WA_PHONE_RE, "Enter a valid WhatsApp number."));

const fields = {
  name: z.string().trim().min(1, "Enter a name."),
  waPhone: waPhoneSchema,
  gstin: gstinSchema,
  leadDays: z.number().int().min(0).max(365),
  contactName: z.string().trim().min(1).max(100),
  email: z.string().trim().max(200).pipe(z.email("Enter a valid email.")),
  paymentTerms: z.string().trim().min(1).max(100),
};

export const createSupplierSchema = z.strictObject({
  ...fields,
  waPhone: fields.waPhone.optional(),
  gstin: fields.gstin.optional(),
  leadDays: fields.leadDays.optional(),
  contactName: fields.contactName.optional(),
  email: fields.email.optional(),
  paymentTerms: fields.paymentTerms.optional(),
});

export const updateSupplierSchema = z
  .strictObject({
    blacklisted: z.boolean().optional(),
    blacklistReason: z.string().trim().min(1).max(200).optional(),
    name: fields.name.optional(),
    waPhone: fields.waPhone.optional(),
    gstin: fields.gstin.optional(),
    leadDays: fields.leadDays.optional(),
    contactName: fields.contactName.optional(),
    email: fields.email.optional(),
    paymentTerms: fields.paymentTerms.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, {
    message: "Send at least one field to change.",
  });

export const listSuppliersQuerySchema = listPartsQuerySchema;
