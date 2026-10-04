import { createServer } from "node:http";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { metricsRequestHandler } from "./metrics-server.js";
import { startDefaultMetrics } from "./metrics.js";

const TOKEN = "t".repeat(40);

describe("metrics request handler", () => {
  it("should serve Prometheus text when no token is configured", async () => {
    const res = await request(createServer(metricsRequestHandler())).get(
      "/metrics",
    );
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/plain");
    expect(res.text).toContain("# TYPE http_server_request_duration_seconds");
  });

  it("should answer 401 for a missing or wrong bearer token", async () => {
    const server = createServer(metricsRequestHandler(TOKEN));
    expect((await request(server).get("/metrics")).status).toBe(401);
    expect(
      (
        await request(server)
          .get("/metrics")
          .set("Authorization", "Bearer wrong")
      ).status,
    ).toBe(401);
  });

  it("should answer 200 for the right bearer token", async () => {
    const res = await request(createServer(metricsRequestHandler(TOKEN)))
      .get("/metrics")
      .set("Authorization", `Bearer ${TOKEN}`);
    expect(res.status).toBe(200);
  });

  it("should answer 404 for any other path", async () => {
    const res = await request(createServer(metricsRequestHandler())).get("/");
    expect(res.status).toBe(404);
  });

  it("should include default metrics only after startDefaultMetrics", async () => {
    const server = createServer(metricsRequestHandler());
    const before = await request(server).get("/metrics");
    expect(before.text).not.toContain("process_cpu_user_seconds_total");
    startDefaultMetrics();
    const after = await request(server).get("/metrics");
    expect(after.text).toContain("process_cpu_user_seconds_total");
  });
});
