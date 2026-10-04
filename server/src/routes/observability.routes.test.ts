import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
const { errorHandler } = await import("../middleware/error.middleware.js");
const { observeRequest } =
  await import("../middleware/request-observer.middleware.js");
const { AppUser } = await import("../models/AppUser.js");
const { bearer } = await import("../test/route-helpers.js");
const { histogramCount, metricValue, seriesLabelValues } =
  await import("../test/metrics-helpers.js");

const REQUEST_METRIC = "http_server_request_duration_seconds";

async function requestLines(): Promise<Record<string, unknown>[]> {
  await vi.waitFor(() => {
    expect(capture.lines().some((l) => l.route !== undefined)).toBe(true);
  });
  return capture.lines().filter((l) => l.route !== undefined);
}

beforeEach(() => capture.clear());

describe("request log line", () => {
  it("should log one line with route, status and duration", async () => {
    await request(app).get("/api/nope");
    const lines = await requestLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      method: "GET",
      route: "unmatched",
      status: 404,
    });
    expect(typeof lines[0]?.durationMs).toBe("number");
    expect(typeof lines[0]?.requestId).toBe("string");
  });

  it("should add userId and role when authenticated and label the route template", async () => {
    const id = "64b000000000000000000001";
    await request(app)
      .get("/api/parts/NOPE-1")
      .set("Authorization", await bearer("admin", id));
    const [line] = await requestLines();
    expect(line).toMatchObject({
      route: "/api/parts/:sku",
      status: 404,
      errorCode: "NOT_FOUND",
      userId: id,
      role: "admin",
    });
    expect(String(line?.msg)).not.toContain("NOPE-1");
  });

  it("should never log secrets, cookies, the password or the email", async () => {
    await AppUser.create({
      name: "Mia",
      role: "manager",
      wa_phone: "919800000010",
      email: "mia@example.com",
      password_hash: "x",
    });
    await request(app)
      .post("/api/auth/login")
      .set("Cookie", "refresh_token=cookie-secret-value")
      .send({ email: "mia@example.com", password: "hunter2-secret" });
    await request(app)
      .post("/api/auth/code/verify")
      .send({ email: "mia@example.com", code: "424242" });
    await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", "refresh_token=cookie-secret-value");
    await request(app)
      .get("/api/me")
      .set("Authorization", "Bearer bearer-secret-value");
    await vi.waitFor(() => expect(capture.lines().length).toBeGreaterThan(3));
    const text = capture.text();
    for (const leaked of [
      "hunter2-secret",
      "cookie-secret-value",
      "bearer-secret-value",
      "424242",
      "mia@example.com",
    ]) {
      expect(text).not.toContain(leaked);
    }
  });

  it("should keep a hostile path on one line and label it unmatched", async () => {
    await request(app).get('/api/x%0D%0A{"level":60}');
    const lines = await requestLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]?.route).toBe("unmatched");
    expect(capture.text().trimEnd().split("\n")).toHaveLength(1);
  });
});

describe("unhandled errors", () => {
  it("should answer 500 without leaking and log the stack once with the request id", async () => {
    const small = express();
    small.use(observeRequest);
    small.get("/boom", () => {
      throw new Error("kaboom-internal");
    });
    small.use(errorHandler);
    const res = await request(small).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("kaboom-internal");
    await vi.waitFor(() =>
      expect(capture.lines().some((l) => l.level === 50)).toBe(true),
    );
    const errors = capture.lines().filter((l) => l.level === 50);
    expect(errors.length).toBeGreaterThanOrEqual(1);
    const unhandled = errors.find((l) => l.msg === "unhandled error");
    expect(unhandled?.requestId).toBe(res.headers["x-request-id"]);
    expect(JSON.stringify(unhandled?.err)).toContain("kaboom-internal");
  });
});

describe("http metrics", () => {
  it("should count requests and error codes", async () => {
    const before = await histogramCount(REQUEST_METRIC, {
      route: "unmatched",
      status_code: 404,
    });
    const errBefore = await metricValue("http_server_errors_total", {
      code: "NOT_FOUND",
      status_code: 404,
    });
    await request(app).get("/api/nope");
    await vi.waitFor(async () => {
      expect(
        await histogramCount(REQUEST_METRIC, {
          route: "unmatched",
          status_code: 404,
        }),
      ).toBe(before + 1);
    });
    expect(
      await metricValue("http_server_errors_total", {
        code: "NOT_FOUND",
        status_code: 404,
      }),
    ).toBe(errBefore + 1);
  });

  it("should keep the route label set small for random paths", async () => {
    const known = await seriesLabelValues(REQUEST_METRIC, "route");
    for (let i = 0; i < 200; i += 1) {
      await request(app).get(`/api/${crypto.randomUUID()}/${i}`);
    }
    await vi.waitFor(async () => {
      const routes = await seriesLabelValues(REQUEST_METRIC, "route");
      const added = [...routes].filter((route) => !known.has(route));
      expect(added.length).toBeLessThanOrEqual(2);
    });
  });

  it("should not expose metrics on the app", async () => {
    expect((await request(app).get("/metrics")).status).toBe(404);
    expect((await request(app).get("/api/metrics")).status).toBe(404);
  });
});
