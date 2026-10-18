import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.js";
import { JWT_AUDIENCE, JWT_ISSUER } from "../lib/jwt.js";
import { logger } from "../lib/logger.js";
import { AppUser } from "../models/AppUser.js";
import { RefreshToken } from "../models/RefreshToken.js";
import { refreshCookieOptions } from "../util/refresh-cookie.util.js";

const PASSWORD = "correct-password";
let userId = "";

beforeEach(async () => {
  const u = await AppUser.create({
    name: "Probe",
    role: "manager",
    wa_phone: "919800000088",
    email: "probe@example.com",
    password_hash: await bcrypt.hash(PASSWORD, 10),
    active: true,
  });
  userId = String(u._id);
});

const rawCookie = (res: request.Response): string =>
  String(res.headers["set-cookie"]?.[0]);
const tokenOf = (res: request.Response): string =>
  /refresh_token=([^;]*)/.exec(rawCookie(res))?.[1] ?? "";

const loginHttp = (keepSignedIn?: boolean): request.Test =>
  request(app)
    .post("/api/auth/login")
    .send({ email: "probe@example.com", password: PASSWORD, keepSignedIn });

const refreshWith = (cookie: string): request.Test =>
  request(app).post("/api/auth/refresh").set("Cookie", cookie);

const refresh = (token: string): request.Test =>
  refreshWith(`refresh_token=${token}`);

const attrs = (cookie: string): string[] =>
  cookie.split(";").map((p) => p.trim());

describe("cookie attributes (D11)", () => {
  it("should set session cookie attributes on login without keepSignedIn", async () => {
    const a = attrs(rawCookie(await loginHttp()));

    expect(a[0]).toMatch(/^refresh_token=[A-Za-z0-9_-]{43}$/);
    expect(a.slice(1).sort()).toEqual([
      "HttpOnly",
      "Path=/api/auth",
      "SameSite=Lax",
    ]);
  });

  it("should set Max-Age and Expires on login with keepSignedIn and rotate without extending", async () => {
    const res = await loginHttp(true);
    const a = attrs(rawCookie(res));
    expect(a).toContain("Max-Age=2592000");
    expect(a.some((p) => p.startsWith("Expires="))).toBe(true);
    expect(a).not.toContain("Secure");

    await RefreshToken.updateMany(
      {},
      { expires_at: new Date(Date.now() + 100_000) },
    );
    const rotated = await refresh(tokenOf(res));
    const age = Number(/Max-Age=(\d+)/.exec(rawCookie(rotated))?.[1]);
    expect(age).toBeLessThanOrEqual(100);
    expect(age).toBeGreaterThan(90);
    const kids = await RefreshToken.find({ used_at: null });
    expect(kids[0]?.expires_at.getTime()).toBe(
      (
        await RefreshToken.findOne({ used_at: { $ne: null } })
      )?.expires_at.getTime(),
    );
  });

  it("should rotate session cookies without Max-Age and expire them server-side at 12h", async () => {
    const res = await loginHttp();
    const row = await RefreshToken.findOne({});
    const ms = (row?.expires_at.getTime() ?? 0) - Date.now();
    expect(ms).toBeGreaterThan(12 * 3600_000 - 10_000);
    expect(ms).toBeLessThanOrEqual(12 * 3600_000);

    const rotated = await refresh(tokenOf(res));
    expect(rawCookie(rotated)).not.toMatch(/Max-Age|Expires/);
    await RefreshToken.updateMany(
      {},
      { expires_at: new Date(Date.now() - 1000) },
    );
    expect((await refresh(tokenOf(rotated))).status).toBe(401);
  });

  it("should add Secure only when the options function is called for production", () => {
    expect(refreshCookieOptions(true).secure).toBe(true);
    expect(refreshCookieOptions(false).secure).toBe(false);
    expect(refreshCookieOptions(true)).toMatchObject({
      path: "/api/auth",
      httpOnly: true,
      sameSite: "lax",
    });
  });

  it("should clear the cookie with the same path and flags on logout", async () => {
    const res = await request(app).post("/api/auth/logout");
    const a = attrs(rawCookie(res));

    expect(res.status).toBe(204);
    expect(a[0]).toBe("refresh_token=");
    expect(a).toEqual(
      expect.arrayContaining(["Path=/api/auth", "HttpOnly", "SameSite=Lax"]),
    );
    expect(rawCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe("hostile cookies", () => {
  it("should answer 401 with a clearing cookie for malformed values", async () => {
    const good = tokenOf(await loginHttp());
    const bad = [
      `refresh_token=${"A".repeat(8192)}`,
      "refresh_token=not base64url!!",
      `refresh_token=${good.slice(0, 42)}`,
      `refresh_token=${good}x`,
      `refresh_token=`,
      `refresh_token=bad; refresh_token=${good}`,
      `xrefresh_token=${good}`,
      `refresh_token=${good}%00`,
    ];
    for (const c of bad) {
      const res = await refreshWith(c);
      expect(res.status, c.slice(0, 40)).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
      expect(res.body.error.message).toBe("Please log in again.");
      expect(rawCookie(res)).toMatch(/^refresh_token=;/);
    }
    expect(await RefreshToken.countDocuments({ used_at: { $ne: null } })).toBe(
      0,
    );
  });

  it("should ignore a valid token in the body, a header or as a Bearer", async () => {
    const res = await loginHttp();
    const good = tokenOf(res);
    const a = await request(app)
      .post("/api/auth/refresh")
      .send({ refresh_token: good, refreshToken: good });
    const b = await request(app)
      .post("/api/auth/refresh")
      .set("X-Refresh-Token", good);
    const c = await request(app)
      .post("/api/auth/refresh")
      .set("Authorization", `Bearer ${res.body.data.accessToken}`);
    const d = await request(app)
      .post("/api/auth/refresh")
      .set("Authorization", `Bearer ${good}`);

    expect([a.status, b.status, c.status, d.status]).toEqual([
      401, 401, 401, 401,
    ]);
    expect(await RefreshToken.countDocuments({ used_at: { $ne: null } })).toBe(
      0,
    );
  });

  it("should issue a session for the token owner when another user's token is sent", async () => {
    const other = await AppUser.create({
      name: "Other",
      role: "mechanic",
      wa_phone: "919800000089",
      email: "other@example.com",
      password_hash: await bcrypt.hash(PASSWORD, 10),
      active: true,
    });
    const r = await request(app)
      .post("/api/auth/login")
      .send({ email: "other@example.com", password: PASSWORD });
    const out = await refresh(tokenOf(r));

    expect(out.body.data.user.id).toBe(String(other._id));
    expect(out.body.data.user.id).not.toBe(userId);
  });
});

describe("refresh behaviour", () => {
  it("should revoke the whole family, including the newest token, on reuse after grace", async () => {
    const first = tokenOf(await loginHttp());
    const second = tokenOf(await refresh(first));
    await RefreshToken.updateMany(
      { used_at: { $ne: null } },
      { used_at: new Date(Date.now() - 20_000) },
    );

    expect((await refresh(first)).status).toBe(401);
    expect(await RefreshToken.countDocuments({ revoked_at: null })).toBe(0);
    expect((await refresh(second)).status).toBe(401);
  });

  it("should revoke the family and refuse when the user is inactive", async () => {
    const t = tokenOf(await loginHttp());
    await AppUser.updateOne({ _id: userId }, { active: false });

    expect((await refresh(t)).status).toBe(401);
    expect(await RefreshToken.countDocuments({ revoked_at: null })).toBe(0);
  });

  it("should carry a role changed in the DB into the new token and response", async () => {
    const t = tokenOf(await loginHttp());
    await AppUser.updateOne(
      { _id: userId },
      { role: "store", name: "Renamed" },
    );
    const res = await refresh(t);
    const payload = JSON.parse(
      Buffer.from(
        res.body.data.accessToken.split(".")[1],
        "base64url",
      ).toString(),
    );

    expect(res.body.data.user).toEqual({
      id: userId,
      name: "Renamed",
      role: "store",
    });
    expect(payload.role).toBe("store");
    expect(payload.sub).toBe(userId);
  });
});

describe("logout", () => {
  it("should answer 204 with no body in every case and refuse the revoked token", async () => {
    const t = tokenOf(await loginHttp());
    const cases = [
      request(app).post("/api/auth/logout"),
      request(app)
        .post("/api/auth/logout")
        .set("Cookie", "refresh_token=garbage"),
      request(app)
        .post("/api/auth/logout")
        .set("Cookie", `refresh_token=${"B".repeat(43)}`),
      request(app).post("/api/auth/logout").set("Authorization", "Bearer junk"),
    ];
    for (const c of cases) {
      const res = await c;
      expect(res.status).toBe(204);
      expect(res.text).toBe("");
    }
    const res = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `refresh_token=${t}`);
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(await RefreshToken.countDocuments({ revoked_at: null })).toBe(0);
    expect((await refresh(t)).status).toBe(401);
  });

  it("should answer 204 even when an expired token is used and revoke it", async () => {
    const t = tokenOf(await loginHttp());
    await RefreshToken.updateMany(
      {},
      { expires_at: new Date(Date.now() - 1000) },
    );
    const res = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `refresh_token=${t}`);

    expect(res.status).toBe(204);
  });

  it("should answer 400 when the body is malformed JSON", async () => {
    const res = await request(app)
      .post("/api/auth/logout")
      .set("Content-Type", "application/json")
      .send("{bad");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });
});

describe("/api/me", () => {
  const mint = async (
    sub: string,
    role: string,
    exp: string | number,
  ): Promise<string> =>
    new SignJWT({ role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(sub)
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(new TextEncoder().encode(process.env.JWT_SECRET));

  it("should take the role from the DB, not the token", async () => {
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${await mint(userId, "admin", "5m")}`);

    expect(res.body.data).toMatchObject({
      id: userId,
      name: "Probe",
      role: "manager",
    });
  });

  it("should return 401 for an expired token and a non-ObjectId subject", async () => {
    const expired = await request(app)
      .get("/api/me")
      .set(
        "Authorization",
        `Bearer ${await mint(userId, "admin", Math.floor(Date.now() / 1000) - 60)}`,
      );
    const weird = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${await mint("not-an-id", "admin", "5m")}`);

    expect(expired.status).toBe(401);
    expect(weird.status).toBe(401);
  });
});

describe("hygiene", () => {
  it("should not log the raw token, its hash, the password or the identifier", async () => {
    const spies = (
      ["info", "warn", "error", "debug", "trace", "fatal"] as const
    ).map((l) => vi.spyOn(logger, l));
    const t = tokenOf(await loginHttp());
    await refresh(t);
    await new Promise((r) => setTimeout(r, 20));
    await RefreshToken.updateMany(
      { used_at: { $ne: null } },
      { used_at: new Date(Date.now() - 20_000) },
    );
    await refresh(t);
    await request(app)
      .post("/api/auth/login")
      .send({ email: "probe@example.com", password: "wrong-pass-xyz" });
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha256").update(t).digest("hex");

    expect(spies[1]?.mock.calls.length).toBeGreaterThan(0);
    for (const secret of [
      t,
      hash,
      PASSWORD,
      "wrong-pass-xyz",
      "probe@example.com",
    ]) {
      expect(logged).not.toContain(secret);
    }
    vi.restoreAllMocks();
  });

  it("should not leak stack traces or Mongo internals in error bodies", async () => {
    const res = await refresh("A".repeat(43));
    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "x" });
    const text = JSON.stringify([res.body, wrong.body]);

    expect(text).not.toMatch(
      /stack|at .*\.ts|MongoServerError|mongoose|node_modules/i,
    );
  });
});
