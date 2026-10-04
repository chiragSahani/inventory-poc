import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { MAX_TRIES } from "../services/login-lockout.service.js";

async function createUser(
  overrides: Partial<{ active: boolean }> = {},
): Promise<void> {
  const password_hash = await bcrypt.hash("correct-password", 10);
  await AppUser.create({
    name: "Store Admin",
    role: "admin",
    wa_phone: "919800000001",
    email: "admin@example.com",
    password_hash,
    active: overrides.active ?? true,
  });
}

describe("POST /api/auth/login", () => {
  it("should return 200 and a valid JWT when credentials are correct", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000001", password: "correct-password" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const token: string = res.body.data.accessToken;
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(process.env.JWT_SECRET),
    );
    expect(payload.role).toBe("admin");
    expect(payload.sub).toBe(res.body.data.user.id);
    expect(res.body.data.user).toEqual({
      id: expect.any(String),
      name: "Store Admin",
      role: "admin",
    });
  });

  it("should set an httpOnly session cookie when keepSignedIn is absent", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000001", password: "correct-password" });

    const cookie = String(res.headers["set-cookie"][0]);
    expect(cookie).toMatch(/^refresh_token=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/api/auth");
    expect(cookie).not.toMatch(/Max-Age|Expires|Secure/);
  });

  it("should set a 30 day cookie when keepSignedIn is true", async () => {
    await createUser();
    const res = await request(app).post("/api/auth/login").send({
      waPhone: "919800000001",
      password: "correct-password",
      keepSignedIn: true,
    });

    expect(String(res.headers["set-cookie"][0])).toContain("Max-Age=2592000");
  });

  it("should return 400 when keepSignedIn is not a boolean", async () => {
    const res = await request(app).post("/api/auth/login").send({
      waPhone: "919800000001",
      password: "x",
      keepSignedIn: "yes",
    });

    expect(res.status).toBe(400);
  });

  it("should return 200 when logging in by email", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "Admin@Example.com", password: "correct-password" });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({
      id: expect.any(String),
      name: "Store Admin",
      role: "admin",
    });
  });

  it("should return 401 when the email password is wrong", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@example.com", password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("should return 400 when both email and phone are sent", async () => {
    const res = await request(app).post("/api/auth/login").send({
      email: "admin@example.com",
      waPhone: "919800000001",
      password: "x",
    });

    expect(res.status).toBe(400);
  });

  it("should return 401 when the password is wrong", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000001", password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(res.body.error.triesLeft).toBe(MAX_TRIES - 1);
  });

  it("should return 401 with the same body as a wrong password when the phone is unknown", async () => {
    await createUser();
    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000001", password: "wrong-password" });
    const unknownPhone = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000099", password: "wrong-password" });

    expect(unknownPhone.status).toBe(401);
    expect(unknownPhone.body).toEqual(wrongPassword.body);
  });

  it("should return 401 when the user is inactive", async () => {
    await createUser({ active: false });
    const res = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000001", password: "correct-password" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("should return 400 when the request body is malformed JSON", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"waPhone":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("should return 429 with retryAfter when 10 different phones fail", async () => {
    let last = await request(app).post("/api/auth/login").send({});
    for (let i = 0; i < 11; i += 1) {
      last = await request(app)
        .post("/api/auth/login")
        .send({ waPhone: `91990000${1000 + i}`, password: "wrong-password" });
    }

    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe("RATE_LIMITED");
    expect(last.body.error.retryAfter).toBeGreaterThan(0);
    expect(last.headers["retry-after"]).toBeDefined();
  });
});
