import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createLogCapture } from "../test/log-capture.js";

const capture = createLogCapture();

vi.mock("./logger.js", async () => {
  const actual =
    await vi.importActual<typeof import("./logger.js")>("./logger.js");
  return {
    ...actual,
    logger: actual.buildLogger(capture.destination, "debug"),
  };
});

const { attachDbMonitor } = await import("./db-monitor.js");
const { histogramCount, metricValue } =
  await import("../test/metrics-helpers.js");

const EMAIL = "secret.person@example.com";

describe("db monitor", () => {
  let conn: mongoose.Connection;

  beforeAll(async () => {
    conn = await mongoose
      .createConnection(process.env.MONGO_URI as string, {
        monitorCommands: true,
      })
      .asPromise();
    attachDbMonitor(conn.getClient(), 0);
  });

  afterAll(async () => {
    await conn.close();
  });

  it("should record the histogram and warn without leaking filter values", async () => {
    const before = await histogramCount("mongodb_command_duration_seconds", {
      command: "find",
      outcome: "ok",
    });
    await conn.collection("app_users").find({ email: EMAIL }).toArray();
    expect(
      await histogramCount("mongodb_command_duration_seconds", {
        command: "find",
        outcome: "ok",
      }),
    ).toBe(before + 1);
    const slow = capture
      .lines()
      .find((l) => l.event === "db.slow_command" && l.command === "find");
    expect(slow).toMatchObject({ collection: "app_users", ok: true });
    expect(capture.text()).not.toContain(EMAIL);
  });

  it("should return the pool gauge to zero once commands finish", async () => {
    await conn.collection("app_users").countDocuments({});
    await vi.waitFor(async () => {
      expect(await metricValue("mongodb_pool_checked_out_connections")).toBe(0);
    });
  });
});
