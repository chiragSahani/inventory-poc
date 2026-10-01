import { createHash } from "node:crypto";

import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";

import { AppUser } from "../models/AppUser.js";
import { LoginFailure } from "../models/LoginFailure.js";
import { login } from "./auth.service.js";
import { verifyCode } from "./login-code.service.js";
import { lockoutKey } from "./login-lockout.service.js";
import type { LoginInput } from "../types/auth.types.js";

const PASSWORD = "correct-password";

beforeEach(async () => {
  await AppUser.create({
    name: "Known",
    role: "store",
    wa_phone: "919800000055",
    email: "known@example.com",
    password_hash: await bcrypt.hash(PASSWORD, 10),
    active: true,
  });
  await AppUser.create({
    name: "Gone",
    role: "store",
    wa_phone: "919800000056",
    email: "gone@example.com",
    password_hash: await bcrypt.hash(PASSWORD, 10),
    active: false,
  });
});

interface Outcome {
  status: number;
  code?: string;
  details?: unknown;
}

async function attempt(input: LoginInput): Promise<Outcome> {
  try {
    await login(input);
    return { status: 200 };
  } catch (err) {
    const e = err as {
      status: number;
      code: string;
      details?: unknown;
      message: string;
    };
    return { status: e.status, code: e.code, details: e.details };
  }
}

const email = (e: string, password = "bad"): LoginInput => ({
  email: e,
  password,
});
const phone = (waPhone: string, password = "bad"): LoginInput => ({
  waPhone,
  password,
});

describe("lockout semantics", () => {
  it("should walk 401 triesLeft 2, 401 triesLeft 1, 429 retryAfter 300", async () => {
    const out = [
      await attempt(email("known@example.com")),
      await attempt(email("known@example.com")),
      await attempt(email("known@example.com")),
    ];

    expect(out).toEqual([
      { status: 401, code: "INVALID_CREDENTIALS", details: { triesLeft: 2 } },
      { status: 401, code: "INVALID_CREDENTIALS", details: { triesLeft: 1 } },
      { status: 429, code: "RATE_LIMITED", details: { retryAfter: 300 } },
    ]);
  });

  it("should reset after success and after window end and lock end", async () => {
    await attempt(email("known@example.com"));
    await attempt(email("known@example.com"));
    expect((await attempt(email("known@example.com", PASSWORD))).status).toBe(
      200,
    );
    expect(await LoginFailure.countDocuments({})).toBe(0);
    expect((await attempt(email("known@example.com"))).details).toEqual({
      triesLeft: 2,
    });

    const past = new Date(Date.now() - 1000);
    await LoginFailure.updateMany({}, { window_ends: past, expires_at: past });
    expect((await attempt(email("known@example.com"))).details).toEqual({
      triesLeft: 2,
    });

    await attempt(email("known@example.com"));
    expect((await attempt(email("known@example.com"))).status).toBe(429);
    await LoginFailure.updateMany({}, { locked_until: past });
    expect((await attempt(email("known@example.com", PASSWORD))).status).toBe(
      200,
    );
  });

  it("should report remaining lock time as retryAfter", async () => {
    await attempt(email("known@example.com"));
    await LoginFailure.updateMany(
      {},
      { locked_until: new Date(Date.now() + 120_000) },
    );
    const out = await attempt(email("known@example.com", PASSWORD));
    const retry = (out.details as { retryAfter: number }).retryAfter;

    expect(out.status).toBe(429);
    expect(retry).toBeGreaterThanOrEqual(119);
    expect(retry).toBeLessThanOrEqual(120);
  });

  it("should give identical sequences for unknown, known and inactive identifiers", async () => {
    const run = async (e: string): Promise<Outcome[]> => [
      await attempt(email(e, "bad")),
      await attempt(email(e)),
      await attempt(email(e)),
      await attempt(email(e)),
    ];
    const known = await run("known@example.com");
    const unknown = await run("nobody@example.com");
    const inactive = await run("gone@example.com");

    expect(unknown).toEqual(known);
    expect(inactive).toEqual(known);
  });

  it("should count a correct password for an inactive user as a failure", async () => {
    const out = await attempt(email("gone@example.com", PASSWORD));

    expect(out).toEqual({
      status: 401,
      code: "INVALID_CREDENTIALS",
      details: { triesLeft: 2 },
    });
  });

  it("should keep email and phone counters separate and normalise phone digits", async () => {
    await attempt(email("known@example.com"));
    await attempt(email("known@example.com"));
    expect((await attempt(phone("919800000055"))).details).toEqual({
      triesLeft: 2,
    });
    expect((await attempt(phone("+91 98000-00055"))).details).toEqual({
      triesLeft: 1,
    });
    expect((await attempt(phone("(91) 9800000055"))).status).toBe(429);
    expect(lockoutKey(phone("+91 98000-00055"))).toBe(
      lockoutKey(phone("919800000055")),
    );
    expect(lockoutKey(email("known@example.com"))).not.toBe(
      lockoutKey(phone("919800000055")),
    );
  });

  it("should store a keyed hash, never the plain identifier", async () => {
    await attempt(email("known@example.com"));
    const doc = await LoginFailure.findOne({}).lean();
    const id = String(doc?._id);

    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toBe(
      createHash("sha256").update("email:known@example.com").digest("hex"),
    );
    expect(JSON.stringify(doc)).not.toContain("known@example.com");
  });

  it("should not block code verification while the password login is locked", async () => {
    await attempt(email("known@example.com"));
    await attempt(email("known@example.com"));
    await attempt(email("known@example.com"));
    expect((await attempt(email("known@example.com", PASSWORD))).status).toBe(
      429,
    );

    await expect(
      verifyCode("known@example.com", "123456", false),
    ).rejects.toMatchObject({
      code: "INVALID_CODE",
    });
  });
});
