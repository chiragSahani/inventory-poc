import { z } from "zod";

export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-f]{24}$/, "Enter a valid id.");

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date format YYYY-MM-DD.")
  .refine(
    (s) => {
      const d = new Date(`${s}T00:00:00.000Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
    },
    { message: "Enter a real date." },
  );

export const emptyBodySchema = z.strictObject({}).optional();

export function positiveMoneySchema(label: string): z.ZodNumber {
  return z
    .number()
    .positive()
    .max(99_999_999.99, { message: `${label} is too large.` })
    .refine((n) => Number(n.toFixed(2)) === n, {
      message: `${label} can have at most 2 decimal places.`,
    });
}
