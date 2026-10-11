import { z } from "zod";

const blankToUndefined = (v: unknown): unknown => (v === "" ? undefined : v);

const envSchema = z.object({
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  NODE_ENV: z.string().default("development"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  PORT: z.coerce.number().int().positive().default(3000),
  // Proxy hops in front of the API (load balancer, nginx). Leave empty when clients connect directly.
  TRUST_PROXY: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(5).optional()),
  // Requests per IP per 15 minutes across /api. A whole factory can share one IP, so keep it generous.
  API_RATE_LIMIT: z.coerce.number().int().positive().default(5000),
  SMTP_HOST: z.preprocess(blankToUndefined, z.string().optional()),
  SMTP_PORT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().positive().optional(),
  ),
  SMTP_USER: z.preprocess(blankToUndefined, z.string().optional()),
  SMTP_PASS: z.preprocess(blankToUndefined, z.string().optional()),
  MAIL_FROM: z.preprocess(blankToUndefined, z.string().optional()),
  // Resend (https://resend.com). When the key is set, mail goes through Resend instead of SMTP.
  RESEND_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  // Where replies go. Useful when MAIL_FROM is Resend's test address and the real inbox is somewhere else.
  MAIL_REPLY_TO: z.preprocess(blankToUndefined, z.string().email().optional()),
  LOG_LEVEL: z.preprocess(
    blankToUndefined,
    z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .optional(),
  ),
  // The invoice mailbox (IMAP). Leave the host empty to run without it; invoices then come in through Upload.
  MAILBOX_HOST: z.preprocess(blankToUndefined, z.string().optional()),
  MAILBOX_PORT: z.preprocess(blankToUndefined, z.coerce.number().int().positive().default(993)),
  MAILBOX_USER: z.preprocess(blankToUndefined, z.string().optional()),
  MAILBOX_PASSWORD: z.preprocess(blankToUndefined, z.string().optional()),
  MAILBOX_FOLDER: z.string().min(1).default("INBOX"),
  MAILBOX_POLL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  // A Docling server (docling-serve) that reads invoice lines out of PDFs and photos. Leave the URL empty to run without it.
  DOCLING_URL: z.preprocess(blankToUndefined, z.string().url().optional()),
  DOCLING_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  // Mistral OCR (a hosted service: the invoice file is sent to Mistral). Used when no Docling server is set, or when OCR_PROVIDER=mistral.
  MISTRAL_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  // Azure Document Intelligence (hosted; the free F0 tier covers about 500 pages a month). Endpoint and key from the Azure resource.
  AZURE_DI_ENDPOINT: z.preprocess(blankToUndefined, z.string().url().optional()),
  AZURE_DI_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  OCR_PROVIDER: z.preprocess(blankToUndefined, z.enum(["docling", "mistral", "azure"]).optional()),
  DOCLING_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(900).default(180),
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

const productionSafe = checkedSchema.refine(
  (env) => env.NODE_ENV !== "production" || env.JWT_SECRET.length >= 32,
  {
    message: "JWT_SECRET must be at least 32 characters in production",
    path: ["JWT_SECRET"],
  },
);

const parsed = productionSafe.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.message}`);
}

export const config = parsed.data;
