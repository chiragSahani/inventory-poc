import { z } from "zod";

import { listPartsQuerySchema } from "./part.validator.js";
import { gstinSchema } from "./supplier.validator.js";

const fields = {
  name: z.string().trim().min(1, "Enter a name.").max(100, "Keep the name under 100 characters."),
  phone: z.string().trim().min(1).max(30),
  email: z.string().trim().max(200).pipe(z.email("Enter a valid email.")),
  gstin: gstinSchema,
  address: z.string().trim().min(1).max(300),
  notes: z.string().trim().min(1).max(500),
};

export const createCustomerSchema = z.strictObject({
  name: fields.name,
  phone: fields.phone.optional(),
  email: fields.email.optional(),
  gstin: fields.gstin.optional(),
  address: fields.address.optional(),
  notes: fields.notes.optional(),
});

export const updateCustomerSchema = z
  .strictObject({
    name: fields.name.optional(),
    phone: fields.phone.optional(),
    email: fields.email.optional(),
    gstin: fields.gstin.optional(),
    address: fields.address.optional(),
    notes: fields.notes.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: "Send at least one field to change." });

export const listCustomersQuerySchema = listPartsQuerySchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
});
