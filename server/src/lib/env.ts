import { z } from "zod";

const blankToUndefined = (v: unknown): unknown => (v === "" ? undefined : v);

const envSchema = z.object({
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  NODE_ENV: z.string().default("development"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  PORT: z.coerce.number().int().positive().default(3000),
  SMTP_HOST: z.preprocess(blankToUndefined, z.string().optional()),
  SMTP_PORT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().positive().optional(),
  ),
  SMTP_USER: z.preprocess(blankToUndefined, z.string().optional()),
  SMTP_PASS: z.preprocess(blankToUndefined, z.string().optional()),
  MAIL_FROM: z.preprocess(blankToUndefined, z.string().optional()),
  LOG_LEVEL: z.preprocess(
    blankToUndefined,
    z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .optional(),
  ),
  INSIGHT_HOUR: z.coerce.number().int().min(0).max(23).default(2),
  SLOW_REQUEST_MS: z.coerce.number().int().min(0).default(1000),
  MONGO_SLOW_MS: z.coerce.number().int().min(0).default(200),
  METRICS_PORT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().positive().optional(),
  ),
  METRICS_HOST: z.string().min(1).default("127.0.0.1"),
  METRICS_TOKEN: z.preprocess(blankToUndefined, z.string().min(32).optional()),
});

const checkedSchema = envSchema.refine(
  (env) =>
    env.NODE_ENV !== "production" ||
    env.METRICS_PORT === undefined ||
    env.METRICS_TOKEN !== undefined,
  {
    message: "METRICS_TOKEN is required in production",
    path: ["METRICS_TOKEN"],
  },
);

const parsed = checkedSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.message}`);
}

export const config = parsed.data;
