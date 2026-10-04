import type { ClientRequest, IncomingMessage, ServerResponse } from "node:http";
import { register } from "node:module";

import type { Span } from "@opentelemetry/api";
import {
  ExpressInstrumentation,
  ExpressLayerType,
} from "@opentelemetry/instrumentation-express";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { MongoDBInstrumentation } from "@opentelemetry/instrumentation-mongodb";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { NodeSDK, logs } from "@opentelemetry/sdk-node";

import { setTelemetryShutdown } from "./lib/telemetry.js";

const IGNORED_PATHS = ["/healthz", "/readyz", "/metrics"];

interface SpanRequest extends IncomingMessage {
  user?: { sub?: string; role?: string };
}

interface SpanResponse extends ServerResponse {
  locals?: Record<string, unknown>;
}

function isEnabled(): boolean {
  const env = process.env;
  if (env.OTEL_SDK_DISABLED === "true") return false;
  return Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT || env.OTEL_TRACES_EXPORTER);
}

function isIgnored(req: IncomingMessage): boolean {
  const path = (req.url ?? "").split("?")[0] ?? "";
  return IGNORED_PATHS.includes(path);
}

function describeRequest(
  span: Span,
  request: IncomingMessage | ClientRequest,
  response: IncomingMessage | ServerResponse,
): void {
  const req = request as SpanRequest;
  const res = response as SpanResponse;
  const locals = res.locals ?? {};
  if (typeof locals.errorCode === "string") {
    span.setAttribute("app.error.code", locals.errorCode);
  }
  if (typeof locals.requestId === "string") {
    span.setAttribute("app.request_id", locals.requestId);
  }
  if (req.user?.sub) span.setAttribute("user.id", req.user.sub);
  if (req.user?.role) span.setAttribute("app.user.role", req.user.role);
}

function logProcessors(): logs.LogRecordProcessor[] {
  const wantsLogs =
    Boolean(process.env.OTEL_EXPORTER_OTLP_ENDPOINT) &&
    process.env.OTEL_LOGS_EXPORTER !== "none";
  if (!wantsLogs) return [];
  return [
    new logs.BatchLogRecordProcessor({ exporter: new OTLPLogExporter() }),
  ];
}

function start(): void {
  process.env.OTEL_METRICS_EXPORTER ??= "none";
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    process.env.OTEL_LOGS_EXPORTER ??= "none";
  }
  register("@opentelemetry/instrumentation/hook.mjs", {
    parentURL: import.meta.url,
    data: { include: ["express", "pino"] },
  });
  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? "inventory-poc-server",
    logRecordProcessors: logProcessors(),
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: isIgnored,
        applyCustomAttributesOnSpan: describeRequest,
      }),
      new ExpressInstrumentation({
        ignoreLayersType: [
          ExpressLayerType.MIDDLEWARE,
          ExpressLayerType.ROUTER,
          ExpressLayerType.REQUEST_HANDLER,
        ],
      }),
      new MongoDBInstrumentation({ enhancedDatabaseReporting: false }),
      new PinoInstrumentation({ disableLogCorrelation: true }),
    ],
  });
  sdk.start();
  setTelemetryShutdown(() => sdk.shutdown());
}

if (isEnabled()) start();
