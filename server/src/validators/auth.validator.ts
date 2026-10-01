import { z } from "zod";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));

export const loginSchema = z.union([
  z.strictObject({ email: emailField, password: z.string().min(1) }),
  z.strictObject({ waPhone: z.string().min(1), password: z.string().min(1) }),
]);

export const sendCodeSchema = z.strictObject({ email: emailField });

export const verifyCodeSchema = z.strictObject({
  email: emailField,
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code."),
});
