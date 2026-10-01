import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { RefreshToken } from "../models/RefreshToken.js";

async function createUser(): Promise<string> {
  const user = await AppUser.create({
    name: "Store Admin",
    role: "admin",
    wa_phone: "919800000001",
    email: "admin@example.com",
    password_hash: await bcrypt.hash("correct-password", 10),
    active: true,
  });
  return String(user._id);
}

const cookieOf = (res: request.Response): string =>
  String(res.headers["set-cookie"][0]);

const tokenOf = (res: request.Response): string =>
  /refresh_token=([^;]*)/.exec(cookieOf(res))?.[1] ?? "";

async function loginCookie(keepSignedIn = false): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({
    email: "admin@example.com",
    password: "correct-password",
    keepSignedIn,
  });
  return tokenOf(res);
}

const refresh = (token: string): request.Test =>
  request(app)
    .post("/api/auth/refresh")
    .set("Cookie", `refresh_token=${token}`);

describe("POST /api/auth/refresh", () => {
  it("should rotate the token and return a fresh session", async () => {
    const id = await createUser();
    const old = await loginCookie();
    const res = await refresh(old);

    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({
      id,
      name: "Store Admin",
      role: "admin",
    });
    const { payload } = await jwtVerify(
      res.body.data.accessToken,
      new TextEncoder().encode(process.env.JWT_SECRET),
    );
    expect(payload.sub).toBe(id);
    expect(tokenOf(res)).not.toBe(old);
    expect((await refresh(tokenOf(res))).status).toBe(200);
    expect(await RefreshToken.countDocuments({ used_at: { $ne: null } })).toBe(
      2,
    );
  });

  it("should keep Max-Age only for keepSignedIn sessions", async () => {
    await createUser();
    const kept = await refresh(await loginCookie(true));
    const session = await refresh(await loginCookie(false));

    const maxAge = Number(/Max-Age=(\d+)/.exec(cookieOf(kept))?.[1]);
    expect(maxAge).toBeGreaterThan(0);
    expect(maxAge).toBeLessThanOrEqual(2592000);
    expect(cookieOf(session)).not.toMatch(/Max-Age|Expires/);
  });

  it("should revoke the whole family when an old token is reused after the grace period", async () => {
    await createUser();
    const old = await loginCookie();
    const next = tokenOf(await refresh(old));
    await RefreshToken.updateMany(
      { used_at: { $ne: null } },
      { used_at: new Date(Date.now() - 20_000) },
    );
    const reuse = await refresh(old);
    const newest = await refresh(next);

    expect(reuse.status).toBe(401);
    expect(await RefreshToken.countDocuments({ revoked_at: null })).toBe(0);
    expect(newest.status).toBe(401);
  });

  it("should accept two parallel refreshes with the same cookie", async () => {
    await createUser();
    const old = await loginCookie();
    const [a, b] = await Promise.all([refresh(old), refresh(old)]);

    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await RefreshToken.countDocuments({})).toBe(3);
    expect(
      await RefreshToken.countDocuments({ revoked_at: { $ne: null } }),
    ).toBe(0);
    expect(await RefreshToken.countDocuments({ used_at: { $ne: null } })).toBe(
      1,
    );
  });

  it("should return 401 for expired, tampered, garbage and missing tokens", async () => {
    await createUser();
    const old = await loginCookie();
    await RefreshToken.updateMany(
      {},
      { expires_at: new Date(Date.now() - 1000) },
    );
    const expired = await refresh(old);
    const fresh = await loginCookie();
    const flipped = `${fresh.slice(0, -1)}${fresh.endsWith("A") ? "B" : "A"}`;
    const tampered = await refresh(flipped);
    const garbage = await refresh("garbage");
    const none = await request(app).post("/api/auth/refresh");

    for (const res of [expired, tampered, garbage, none]) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
      expect(cookieOf(res)).toContain("Expires=Thu, 01 Jan 1970");
    }
  });

  it("should revoke the family and return 401 when the user is deactivated", async () => {
    const id = await createUser();
    const old = await loginCookie();
    await AppUser.updateOne({ _id: id }, { active: false });
    const res = await refresh(old);

    expect(res.status).toBe(401);
    expect(await RefreshToken.countDocuments({ revoked_at: null })).toBe(0);
  });

  it("should use the role from the database when it changed", async () => {
    const id = await createUser();
    const old = await loginCookie();
    await AppUser.updateOne({ _id: id }, { role: "store" });
    const res = await refresh(old);

    expect(res.body.data.user.role).toBe("store");
    const { payload } = await jwtVerify(
      res.body.data.accessToken,
      new TextEncoder().encode(process.env.JWT_SECRET),
    );
    expect(payload.role).toBe("store");
  });
});

describe("POST /api/auth/logout", () => {
  it("should clear the cookie and revoke the token", async () => {
    await createUser();
    const old = await loginCookie();
    const res = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `refresh_token=${old}`);

    expect(res.status).toBe(204);
    expect(cookieOf(res)).toContain("Path=/api/auth");
    expect(cookieOf(res)).toContain("Expires=Thu, 01 Jan 1970");
    expect((await refresh(old)).status).toBe(401);
  });

  it("should return 204 without a cookie", async () => {
    const res = await request(app).post("/api/auth/logout");

    expect(res.status).toBe(204);
  });
});
