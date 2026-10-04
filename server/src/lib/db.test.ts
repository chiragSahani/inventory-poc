import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { bumpCounter } from "../repositories/counter.repository.js";
import { metricValue } from "../test/metrics-helpers.js";
import { withTransaction } from "./db.js";

describe("withTransaction", () => {
  it("should roll back the insert when the callback throws", async () => {
    await expect(
      withTransaction(async (session) => {
        await Part.create([{ _id: "P-1", name: "Bearing" }], { session });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(Part.countDocuments()).resolves.toBe(0);
  });

  it("should count committed and failed transactions", async () => {
    const committed = await metricValue("db_transactions_total", {
      outcome: "committed",
    });
    const failed = await metricValue("db_transactions_total", {
      outcome: "failed",
    });
    await withTransaction(async () => 1);
    await expect(
      withTransaction(async () => {
        throw new Error("nope");
      }),
    ).rejects.toThrow("nope");
    expect(
      await metricValue("db_transactions_total", { outcome: "committed" }),
    ).toBe(committed + 1);
    expect(
      await metricValue("db_transactions_total", { outcome: "failed" }),
    ).toBe(failed + 1);
  });

  it("should count retries when two transactions conflict", async () => {
    const retries = await metricValue("db_transaction_retries_total");
    let firstAttempts = 0;
    const run = (): Promise<number> =>
      withTransaction(async (session) => {
        const seq = await bumpCounter("conflict", session);
        if (firstAttempts < 2) {
          firstAttempts += 1;
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
        return seq;
      });
    const results = await Promise.all([run(), run()]);
    expect([...results].sort()).toEqual([1, 2]);
    expect(await metricValue("db_transaction_retries_total")).toBeGreaterThan(
      retries,
    );
  });
});
