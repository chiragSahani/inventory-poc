import { trace } from "@opentelemetry/api";
import {
  pino,
  stdSerializers,
  stdTimeFunctions,
  type DestinationStream,
  type Logger,
} from "pino";

import { config } from "./env.js";
import { getRequestId } from "./request-context.js";

const SECRET_KEYS = [
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "refresh_token",
  "secret",
  "body",
];

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "headers.authorization",
  "headers.cookie",
  "req.body",
  ...SECRET_KEYS,
  ...SECRET_KEYS.map((key) => `*.${key}`),
];

const DROPPED_ERROR_FIELDS = [
  "keyValue",
  "keyPattern",
  "errorResponse",
  "command",
];

function serializeError(err: unknown): unknown {
  const base = stdSerializers.err(err as Error) as unknown as Record<
    string,
    unknown
  >;
  const out: Record<string, unknown> = { ...base };
  for (const field of DROPPED_ERROR_FIELDS) delete out[field];
  if (out.code === 11000) {
    out.message = "E11000 duplicate key";
    out.stack = "Error: E11000 duplicate key";
  }
  return out;
}

function defaultLevel(): string {
  if (config.LOG_LEVEL) return config.LOG_LEVEL;
  if (config.NODE_ENV === "test") return "silent";
  if (config.NODE_ENV === "production") return "info";
  return "debug";
}

function mixin(): Record<string, string> {
  const out: Record<string, string> = {};
  const requestId = getRequestId();
  if (requestId) out.requestId = requestId;
  const ctx = trace.getActiveSpan()?.spanContext();
  if (ctx && trace.isSpanContextValid(ctx)) {
    out.trace_id = ctx.traceId;
    out.span_id = ctx.spanId;
  }
  return out;
}

export function buildLogger(
  destination?: DestinationStream,
  level: string = defaultLevel(),
): Logger {
  return pino(
    {
      level,
      timestamp: stdTimeFunctions.isoTime,
      redact: { paths: REDACT_PATHS, censor: "[redacted]" },
      serializers: { err: serializeError },
      mixin,
    },
    destination,
  );
}

export const logger = buildLogger();
