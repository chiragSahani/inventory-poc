import bcrypt from "bcryptjs";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { LoginFailure } from "../models/LoginFailure.js";
import { RefreshToken } from "../models/RefreshToken.js";
import { login } from "../services/auth.service.js";
import { MAX_TRIES } from "../services/login-lockout.service.js";
import type { IssuedSession } from "../types/auth.types.js";

const EMAIL = "race@example.com";
const PASSWORD = "correct-password";

beforeEach(async () => {
  await AppUser.create({
    name: "Racer",
    role: "manager",
    wa_phone: "919800000077",
    email: EMAIL,
    password_hash: await bcrypt.hash(PASSWORD, 10),
    active: true,
  });
});

const tokenOf = (res: request.Response): string =>
  /refresh_token=([^;]*)/.exec(String(res.headers["set-cookie"]?.[0]))?.[1] ??
  "";

const loginHttp = (): request.Test =>
  request(app)
    .post("/api/auth/login")
    .send({ email: EMAIL, password: PASSWORD });

const refresh = (token: string): request.Test =>
  request(app)
    .post("/api/auth/refresh")
    .set("Cookie", `refresh_token=${token}`);

const logout = (token: string): request.Test =>
  request(app).post("/api/auth/logout").set("Cookie", `refresh_token=${token}`);

async function settle(
  fn: () => Promise<IssuedSession>,
): Promise<{ status: number; triesLeft?: number; retryAfter?: number }> {
  try {
    await fn();
    return { status: 200 };
  } catch (err) {
    const e = err as {
      status: number;
      details?: { triesLeft?: number; retryAfter?: number };
    };
    return { status: e.status, ...e.details };
  }
}

describe("session races", () => {
  it("should serve 20 parallel refreshes with one cookie within grace and claim the old row once", async () => {
    for (let round = 0; round < 5; round++) {
      await RefreshToken.deleteMany({});
      const old = tokenOf(await loginHttp());
      const results = await Promise.all(
        Array.from({ length: 20 }, () => refresh(old)),
      );

      expect(results.map((r) => r.status)).toEqual(Array(20).fill(200));
      expect(
        await RefreshToken.countDocuments({ revoked_at: { $ne: null } }),
      ).toBe(0);
      expect(
        await RefreshToken.countDocuments({ used_at: { $ne: null } }),
      ).toBe(1);
      expect(await RefreshToken.countDocuments({})).toBe(21);
      expect(new Set(results.map((r) => tokenOf(r))).size).toBe(20);
    }
  });

  it("should give exactly the remaining 401s and then 429s for 10 parallel wrong logins", async () => {
    for (let round = 0; round < 5; round++) {
      await LoginFailure.deleteMany({});
      const out = await Promise.all(
        Array.from({ length: 10 }, () =>
          settle(() => login({ email: EMAIL, password: "nope" })),
        ),
      );
      const s401 = out.filter((o) => o.status === 401);
      const s429 = out.filter((o) => o.status === 429);

      const tries = Array.from({ length: MAX_TRIES - 1 }, (_, i) => i + 1);
      expect(s401.map((o) => o.triesLeft).sort()).toEqual(tries);
      expect(s429).toHaveLength(10 - (MAX_TRIES - 1));
      expect(s429.every((o) => o.retryAfter !== undefined)).toBe(true);
      const correct = await settle(() =>
        login({ email: EMAIL, password: PASSWORD }),
      );
      expect(correct.status).toBe(429);
    }
  });

  it("should leave no usable token in the family after logout completes alongside refreshes", async () => {
    let leaks = 0;
    for (let round = 0; round < 25; round++) {
      await RefreshToken.deleteMany({});
      const old = tokenOf(await loginHttp());
      const family = (await RefreshToken.findOne({}))?.family_id;
      await Promise.all([
        refresh(old),
        refresh(old),
        logout(old),
        loginHttp(),
        refresh(old),
      ]);
      const usable = await RefreshToken.countDocuments({
        family_id: family,
        revoked_at: null,
        used_at: null,
      });
      if (usable > 0) leaks++;
    }

    expect(leaks).toBe(0);
  });
});
