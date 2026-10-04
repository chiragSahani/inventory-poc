import bcrypt from "bcryptjs";
import { describe, expect, it, vi } from "vitest";

import { AppUser } from "../models/AppUser.js";
import { LoginFailure } from "../models/LoginFailure.js";
import type { ErrorDetails } from "../types/http.types.js";
import { AppError } from "../util/app-error.js";
import { login } from "./auth.service.js";
import { verifyCode } from "./login-code.service.js";
import { LOCK_SECONDS, MAX_TRIES } from "./login-lockout.service.js";
import { LoginCode } from "../models/LoginCode.js";
import { createHmac } from "node:crypto";

vi.mock("../lib/mailer.js");

const EMAIL = "admin@example.com";

async function createUser(active = true): Promise<void> {
  await AppUser.create({
    name: "Store Admin",
    role: "admin",
    wa_phone: "919800000001",
    email: EMAIL,
    password_hash: await bcrypt.hash("correct-password", 10),
    active,
  });
}

interface Outcome {
  status: number;
  code: string;
  details?: ErrorDetails;
}

async function attempt(
  who: { email: string } | { waPhone: string },
  password: string,
): Promise<Outcome> {
  try {
    await login({ ...who, password });
    return { status: 200, code: "OK" };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    return { status: err.status, code: err.code, details: err.details };
  }
}

const byEmail = (password: string): Promise<Outcome> =>
  attempt({ email: EMAIL }, password);

async function failTimes(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await byEmail("x");
}

describe("login lockout", () => {
  it("should count tries down, then lock with retryAfter", async () => {
    await createUser();
    const outcomes: Outcome[] = [];
    for (let i = 0; i < MAX_TRIES + 1; i++) outcomes.push(await byEmail("x"));

    const expected = [...Array<number>(MAX_TRIES - 1).fill(401), 429, 429];
    expect(outcomes.map((o) => o.status)).toEqual(expected);
    expect(outcomes[0].details).toEqual({ triesLeft: MAX_TRIES - 1 });
    expect(outcomes[MAX_TRIES - 2].details).toEqual({ triesLeft: 1 });
    expect(outcomes[MAX_TRIES - 1].details).toEqual({
      retryAfter: LOCK_SECONDS,
    });
  });

  it("should reset the count after a success", async () => {
    await createUser();
    await failTimes(MAX_TRIES - 2);
    expect((await byEmail("correct-password")).status).toBe(200);

    expect((await byEmail("x")).details).toEqual({ triesLeft: MAX_TRIES - 1 });
  });

  it("should treat unknown and known emails identically", async () => {
    await createUser();
    const known = [await byEmail("x"), await byEmail("x"), await byEmail("x")];
    const unknown = [
      await attempt({ email: "nobody@example.com" }, "x"),
      await attempt({ email: "nobody@example.com" }, "x"),
      await attempt({ email: "nobody@example.com" }, "x"),
    ];

    expect(unknown).toEqual(known);
  });

  it("should count an inactive user with the correct password as a failure", async () => {
    await createUser(false);

    expect(await byEmail("correct-password")).toEqual({
      status: 401,
      code: "INVALID_CREDENTIALS",
      details: { triesLeft: MAX_TRIES - 1 },
    });
  });

  it("should give fresh tries when the window has ended", async () => {
    await createUser();
    await byEmail("x");
    const past = new Date(Date.now() - 1000);
    await LoginFailure.updateMany({}, { window_ends: past, expires_at: past });

    expect((await byEmail("x")).details).toEqual({ triesLeft: MAX_TRIES - 1 });
  });

  it("should let the correct password in when the lock has ended", async () => {
    await createUser();
    await failTimes(MAX_TRIES);
    await LoginFailure.updateMany(
      {},
      { locked_until: new Date(Date.now() - 1000) },
    );

    expect((await byEmail("correct-password")).status).toBe(200);
  });

  it("should report the remaining lock time", async () => {
    await createUser();
    await byEmail("x");
    await LoginFailure.updateMany(
      {},
      { locked_until: new Date(Date.now() + 120_000) },
    );
    const res = await byEmail("correct-password");

    expect(res.status).toBe(429);
    expect(res.details?.retryAfter).toBeGreaterThanOrEqual(119);
    expect(res.details?.retryAfter).toBeLessThanOrEqual(120);
  });

  it("should allow exactly the remaining 401s among parallel wrong attempts", async () => {
    await createUser();
    const outcomes = await Promise.all(
      Array.from({ length: MAX_TRIES + 2 }, () => byEmail("x")),
    );
    const failures = outcomes.filter((o) => o.status === 401);
    const tries = Array.from({ length: MAX_TRIES - 1 }, (_, i) => i + 1);

    expect(failures.map((o) => o.details?.triesLeft).sort()).toEqual(tries);
    expect(outcomes.filter((o) => o.status === 429)).toHaveLength(3);
  });

  it("should keep separate counters for email and phone", async () => {
    await createUser();
    await byEmail("x");
    const phone = await attempt({ waPhone: "919800000001" }, "x");

    expect(phone.details).toEqual({ triesLeft: MAX_TRIES - 1 });
  });

  it("should not block code verification when the password is locked", async () => {
    await createUser();
    await failTimes(MAX_TRIES);
    const code = "123456";
    const code_hash = createHmac("sha256", process.env.JWT_SECRET ?? "")
      .update(code)
      .digest("hex");
    await LoginCode.create({
      email: EMAIL,
      code_hash,
      expires_at: new Date(Date.now() + 60_000),
    });
    const session = await verifyCode(EMAIL, code, false);

    expect(session.user.role).toBe("admin");
  });
});
