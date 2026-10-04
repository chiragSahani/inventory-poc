import {
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
} from "@opentelemetry/api";

import { AppError } from "../util/app-error.js";

const TRACER_NAME = "inventory-poc-server";

function recordFailure(span: Span, err: unknown): void {
  if (err instanceof AppError && err.status < 500) {
    span.setAttribute("app.error.code", err.code);
    return;
  }
  span.recordException(err instanceof Error ? err : String(err));
  span.setStatus({ code: SpanStatusCode.ERROR });
}

export async function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T>,
  attributes?: Attributes,
): Promise<T> {
  return trace
    .getTracer(TRACER_NAME)
    .startActiveSpan(name, { attributes }, async (span) => {
      try {
        return await fn(span);
      } catch (err) {
        recordFailure(span, err);
        throw err;
      } finally {
        span.end();
      }
    });
}

export function addSpanAttributes(attributes: Attributes): void {
  trace.getActiveSpan()?.setAttributes(attributes);
}

type ShutdownHook = () => Promise<void>;

let shutdownHook: ShutdownHook | undefined;

export function setTelemetryShutdown(hook: ShutdownHook): void {
  shutdownHook = hook;
}

export async function shutdownTelemetry(): Promise<void> {
  const hook = shutdownHook;
  shutdownHook = undefined;
  if (hook) await hook();
}
