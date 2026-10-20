import { describe, expect, it } from "vitest";

import { msUntilIstHour } from "./alert-job.service.js";

describe("msUntilIstHour", () => {
  it("should wait until 9 am India time, which is 03:30 UTC", () => {
    expect(msUntilIstHour(9, new Date("2026-10-20T03:00:00.000Z"))).toBe(30 * 60 * 1000);
  });

  it("should wait for tomorrow once today's hour has gone", () => {
    expect(msUntilIstHour(9, new Date("2026-10-20T03:30:00.000Z"))).toBe(24 * 60 * 60 * 1000);
  });
});
