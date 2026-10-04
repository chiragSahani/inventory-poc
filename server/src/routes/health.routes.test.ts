import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createLogCapture } from "../test/log-capture.js";

const capture = createLogCapture();

vi.mock("../lib/logger.js", async () => {
  const actual =
    await vi.importActual<typeof import("../lib/logger.js")>(
      "../lib/logger.js",
    );
  return {
    ...actual,
    logger: actual.buildLogger(capture.destination, "debug"),
  };
});

const { app } = await import("../app.js");
const { seriesLabelValues } = await import("../test/metrics-helpers.js");

describe("health endpoints", () => {
  it("should answer /healthz with 200 and the envelope", async () => {
    const res = await request(app).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { status: "ok" },
      error: null,
      meta: null,
    });
  });

  it("should answer /readyz with 200 when the primary is writable", async () => {
    const res = await request(app).get("/readyz");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ status: "ready" });
  });

  it("should not appear in logs or metric labels", async () => {
    await request(app).get("/healthz");
    await request(app).get("/readyz");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(capture.text()).toBe("");
    const routes = await seriesLabelValues(
      "http_server_request_duration_seconds",
      "route",
    );
    expect(routes.has("/healthz")).toBe(false);
    expect(routes.has("/readyz")).toBe(false);
  });

  it("should answer /readyz with 503 NOT_READY within 2s when disconnected", async () => {
    await mongoose.disconnect();
    const started = Date.now();
    const res = await request(app).get("/readyz");
    expect(Date.now() - started).toBeLessThan(2500);
    expect(res.status).toBe(503);
    expect(res.body.error).toEqual({
      code: "NOT_READY",
      message: "Service not ready.",
    });
  });
});
