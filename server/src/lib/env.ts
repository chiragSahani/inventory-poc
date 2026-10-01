import { z } from "zod";

const blankToUndefined = (v: unknown): unknown => (v === "" ? undefined : v);

const envSchema = z.object({
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  NODE_ENV: z.string().default("development"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  PORT: z.coerce.number().int().positive().default(3000),
  SMTP_HOST: z.preprocess(blankToUndefined, z.string().optional()),
  SMTP_PORT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().positive().optional(),
  ),
  SMTP_USER: z.preprocess(blankToUndefined, z.string().optional()),
  SMTP_PASS: z.preprocess(blankToUndefined, z.string().optional()),
  MAIL_FROM: z.preprocess(blankToUndefined, z.string().optional()),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.message}`);
}

export const config = parsed.data;
