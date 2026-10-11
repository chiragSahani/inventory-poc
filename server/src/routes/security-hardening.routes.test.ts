import express from "express";
import { SignJWT } from "jose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.js";
import { JWT_AUDIENCE, JWT_ISSUER } from "../lib/jwt.js";
import { errorHandler } from "../middleware/error.middleware.js";
import { limiter } from "../middleware/rate-limit.middleware.js";
import { bearer } from "../test/route-helpers.js";

const secret = (): Uint8Array =>
  new TextEncoder().encode(process.env.JWT_SECRET);

function mint(alg: string, withAudience: boolean): Promise<string> {
  const jwt = new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg })
    .setSubject("64b000000000000000000001")
    .setIssuer(JWT_ISSUER)
    .setIssuedAt()
    .setExpirationTime("5m");
  return (withAudience ? jwt.setAudience(JWT_AUDIENCE) : jwt).sign(secret());
}

function expectNoLeak(body: Record<string, unknown>): void {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/stack|at \w+ \(|Mongo|E11000|\.ts:/);
}

describe("security headers", () => {
  it("should send a locked-down CSP, HSTS and nosniff when the API answers", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.headers["content-security-policy"]).toBe(
      "default-src 'none';frame-ancestors 'none'",
    );
    expect(res.headers["strict-transport-security"]).toMatch(/max-age=\d+/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("should not echo a foreign origin when a preflight comes from another site", async () => {
    const res = await request(app)
      .options("/api/auth/login")
      .set("Origin", "https://evil.example")
      .set("Access-Control-Request-Method", "POST");

    expect(res.headers["access-control-allow-origin"]).not.toBe(
      "https://evil.example",
    );
  });
});

describe("tokens", () => {
  it("should return 401 when the token uses a different algorithm", async () => {
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${await mint("HS512", true)}`);

    expect(res.status).toBe(401);
  });

  it("should return 401 when the token has no audience", async () => {
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${await mint("HS256", false)}`);

    expect(res.status).toBe(401);
  });
});

describe("input", () => {
  it("should reject a $-operator payload when it is sent as the login email", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: { $gt: "" }, password: { $ne: null } });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should treat bracketed query keys as plain text when a search tries an operator", async () => {
    const res = await request(app)
      .get("/api/parts?q[$ne]=x&q[$regex]=.*")
      .set("Authorization", await bearer("admin"));

    expect(res.status).toBeLessThan(500);
  });

  it("should answer 413 in the envelope when the JSON body is too large", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ email: "a@b.co", password: "x".repeat(200_000) }));

    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({
      success: false,
      error: { code: "PAYLOAD_TOO_LARGE" },
    });
  });

  it("should not fail with a 500 when an id in the path is junk", async () => {
    const auth = await bearer("admin");
    const paths = [
      "/api/invoices/not-an-id",
      "/api/invoice-drafts/%24ne",
      "/api/issue-requests/not-an-id",
      "/api/purchase-orders/not-an-id",
      "/api/suppliers/not-an-id",
      "/api/stock-counts/not-an-id",
      "/api/parts/images/not-an-id",
    ];
    for (const path of paths) {
      const res = await request(app).get(path).set("Authorization", auth);
      expect(res.status, path).toBeLessThan(500);
    }
  });
});

describe("errors", () => {
  it("should answer 404 in the envelope when the path is unknown", async () => {
    const res = await request(app).get("/api/nope");

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      data: null,
      error: { code: "NOT_FOUND" },
    });
  });

  it("should hide the message and stack when an unexpected error is thrown", async () => {
    const boom = express();
    boom.get("/", () => {
      throw new Error("MongoServerError: E11000 duplicate key at secret.ts:12");
    });
    boom.use(errorHandler);

    const res = await request(boom).get("/");

    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({
      code: "INTERNAL_ERROR",
      message: "Something went wrong. Please try again.",
    });
    expectNoLeak(res.body);
  });

  it("should answer 400 without internals when the JSON is malformed", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email":');

    expect(res.status).toBe(400);
    expectNoLeak(res.body);
  });
});

describe("general rate limit", () => {
  it("should answer 429 with retryAfter when an IP goes over the limit", async () => {
    const small = express();
    small.use(limiter(false, 2));
    small.get("/", (_req, res) => {
      res.json({ ok: true });
    });

    await request(small).get("/");
    await request(small).get("/");
    const res = await request(small).get("/");

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
    expect(res.body.error.retryAfter).toBeGreaterThan(0);
  });
});

describe("environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("should refuse to start when the JWT secret is short in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JWT_SECRET", "short");
    vi.resetModules();

    await expect(import("../lib/env.js")).rejects.toThrow(/JWT_SECRET/);
  });

  it("should start when the JWT secret is long enough in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JWT_SECRET", "x".repeat(32));
    vi.resetModules();

    await expect(import("../lib/env.js")).resolves.toHaveProperty("config");
  });
});
