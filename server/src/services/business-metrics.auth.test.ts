import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createLogCapture } from "../test/log-capture.js";

const capture = createLogCapture();

vi.mock("../lib/mailer.js");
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

const { AppUser } = await import("../models/AppUser.js");
const { RefreshToken } = await import("../models/RefreshToken.js");
const { login } = await import("./auth.service.js");
const { verifyCode } = await import("./login-code.service.js");
const { MAX_TRIES } = await import("./login-lockout.service.js");
const { issueRefreshToken, rotateRefreshToken } =
  await import("./refresh-token.service.js");
const { metricValue } = await import("../test/metrics-helpers.js");

const EMAIL = "pii.person@example.com";
const PHONE = "919800000077";

function events(): string[] {
  return capture.lines().map((l) => String(l.event));
}

async function seedUser(): Promise<void> {
  await AppUser.create({
    name: "Pii Person",
    role: "admin",
    wa_phone: PHONE,
    email: EMAIL,
    password_hash: await bcrypt.hash("right-password", 10),
  });
}

const swallow = (p: Promise<unknown>): Promise<unknown> => p.catch(() => null);

beforeEach(() => capture.clear());

describe("auth metrics and events", () => {
  it("should count a successful password login and log it without PII", async () => {
    await seedUser();
    const before = await metricValue("auth_logins_total", {
      method: "password",
      outcome: "success",
    });
    await login({ email: EMAIL, password: "right-password" });
    expect(
      await metricValue("auth_logins_total", {
        method: "password",
        outcome: "success",
      }),
    ).toBe(before + 1);
    expect(events()).toContain("auth.login.success");
    const text = capture.text();
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain(PHONE);
    expect(text).not.toContain("right-password");
  });

  it("should count failures and a lockout through login()", async () => {
    await seedUser();
    const failures = await metricValue("auth_logins_total", {
      method: "password",
      outcome: "failure",
    });
    const lockouts = await metricValue("auth_lockouts_total");
    const locked = await metricValue("auth_logins_total", {
      method: "password",
      outcome: "locked",
    });
    for (let i = 0; i < MAX_TRIES; i += 1) {
      await swallow(login({ email: EMAIL, password: "wrong" }));
    }
    await swallow(login({ email: EMAIL, password: "right-password" }));
    expect(
      await metricValue("auth_logins_total", {
        method: "password",
        outcome: "failure",
      }),
    ).toBe(failures + MAX_TRIES);
    expect(await metricValue("auth_lockouts_total")).toBe(lockouts + 1);
    expect(
      await metricValue("auth_logins_total", {
        method: "password",
        outcome: "locked",
      }),
    ).toBe(locked + 1);
    expect(events()).toEqual(
      expect.arrayContaining(["auth.login.failure", "auth.lockout"]),
    );
    expect(capture.text()).not.toContain(EMAIL);
  });

  it("should count a failed code verification", async () => {
    const before = await metricValue("auth_logins_total", {
      method: "code",
      outcome: "failure",
    });
    await swallow(verifyCode(EMAIL, "123456", false));
    expect(
      await metricValue("auth_logins_total", {
        method: "code",
        outcome: "failure",
      }),
    ).toBe(before + 1);
    expect(capture.text()).not.toContain("123456");
  });
});

describe("refresh metrics and events", () => {
  it("should count rotated, grace and reuse_detected", async () => {
    const userId = new Types.ObjectId().toHexString();
    const rotated = await metricValue("auth_refresh_total", {
      outcome: "rotated",
    });
    const grace = await metricValue("auth_refresh_total", { outcome: "grace" });
    const reuse = await metricValue("auth_refresh_total", {
      outcome: "reuse_detected",
    });
    const { token } = await issueRefreshToken(userId, false);
    await rotateRefreshToken(token);
    await rotateRefreshToken(token);
    await RefreshToken.updateMany(
      {},
      { used_at: new Date(Date.now() - 60_000) },
    );
    await swallow(rotateRefreshToken(token));
    expect(
      await metricValue("auth_refresh_total", { outcome: "rotated" }),
    ).toBe(rotated + 1);
    expect(await metricValue("auth_refresh_total", { outcome: "grace" })).toBe(
      grace + 1,
    );
    expect(
      await metricValue("auth_refresh_total", { outcome: "reuse_detected" }),
    ).toBe(reuse + 1);
    const warn = capture
      .lines()
      .find((l) => l.event === "auth.refresh.reuse_detected");
    expect(warn?.level).toBe(40);
    expect(capture.text()).not.toContain(token);
  });
});
