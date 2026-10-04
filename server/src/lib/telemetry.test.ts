import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AppError } from "../util/app-error.js";
import { createLogCapture } from "../test/log-capture.js";
import { withTransaction } from "./db.js";
import { buildLogger } from "./logger.js";
import { withSpan } from "./telemetry.js";

const exporter = new InMemorySpanExporter();
const provider = new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(exporter)],
});

beforeAll(() => {
  provider.register();
});

afterAll(async () => {
  trace.disable();
  context.disable();
  await provider.shutdown();
});

beforeEach(() => exporter.reset());

describe("withSpan", () => {
  it("should nest db.transaction under the caller span with an attempts attribute", async () => {
    await withSpan("outer", () => withTransaction(async () => 1));
    const spans = exporter.getFinishedSpans();
    const tx = spans.find((s) => s.name === "db.transaction");
    const outer = spans.find((s) => s.name === "outer");
    expect(tx?.attributes["db.transaction.attempts"]).toBe(1);
    expect(tx?.parentSpanContext?.spanId).toBe(outer?.spanContext().spanId);
  });

  it("should leave status unset and record the code for a 4xx AppError", async () => {
    await expect(
      withSpan("conflict", async () => {
        throw new AppError("PART_EXISTS", 409, "exists");
      }),
    ).rejects.toThrow("exists");
    const span = exporter.getFinishedSpans()[0];
    expect(span?.status.code).toBe(SpanStatusCode.UNSET);
    expect(span?.attributes["app.error.code"]).toBe("PART_EXISTS");
  });

  it("should set ERROR and record the exception for any other error", async () => {
    await expect(
      withSpan("broken", async () => {
        throw new Error("kaput");
      }),
    ).rejects.toThrow("kaput");
    const span = exporter.getFinishedSpans()[0];
    expect(span?.status.code).toBe(SpanStatusCode.ERROR);
    expect(span?.events.some((e) => e.name === "exception")).toBe(true);
  });
});

describe("log correlation", () => {
  it("should add trace_id and span_id inside a span and none outside", async () => {
    const cap = createLogCapture();
    const log = buildLogger(cap.destination, "debug");
    let expected = "";
    await withSpan("logged", async (span) => {
      expected = span.spanContext().traceId;
      log.info("inside");
    });
    log.info("outside");
    const [inside, outside] = cap.lines();
    expect(inside?.trace_id).toBe(expected);
    expect(typeof inside?.span_id).toBe("string");
    expect(outside?.trace_id).toBeUndefined();
  });
});
