import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { MAX_TRIES } from "../services/login-lockout.service.js";

// The web app's login form depends on these exact shapes (web/src/lib/auth.ts and hooks/useLogin.ts).

const EMAIL = "admin@example.com";
const PASSWORD = "correct-password";

async function seedAdmin(): Promise<void> {
  await AppUser.create({
    name: "Store Admin",
    role: "admin",
    wa_phone: "919800000001",
    email: EMAIL,
    password_hash: await bcrypt.hash(PASSWORD, 10),
    active: true,
  });
}

const login = (password: string): request.Test =>
  request(app).post("/api/auth/login").send({ email: EMAIL, password });

describe("login contract with the web app", () => {
  it("should answer success with { success, data: { accessToken, user: { id, name, role } } }", async () => {
    await seedAdmin();
    const res = await login(PASSWORD);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        accessToken: expect.any(String),
        user: { id: expect.any(String), name: "Store Admin", role: "admin" },
      },
      error: null,
      meta: null,
    });
  });

  it("should keep the token out of the body's cookie fields and set the refresh cookie httpOnly, Lax and scoped to /api/auth", async () => {
    await seedAdmin();
    const res = await login(PASSWORD);
    const cookie = String(res.headers["set-cookie"]);

    expect(cookie).toContain("refresh_token=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/api/auth");
    expect(cookie).not.toContain(res.body.data.accessToken);
  });

  it("should answer a wrong password with a 401 whose error carries code, message and triesLeft", async () => {
    await seedAdmin();
    const res = await login("wrong");

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatchObject({
      code: "INVALID_CREDENTIALS",
      triesLeft: MAX_TRIES - 1,
    });
    expect(typeof res.body.error.message).toBe("string");
  });

  it("should answer an unknown email with the same status and body as a wrong password", async () => {
    await seedAdmin();
    const wrong = await login("wrong");
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "wrong" });

    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body).toEqual(wrong.body);
  });

  it("should answer a lockout with a 429 whose error carries retryAfter in seconds", async () => {
    await seedAdmin();
    for (let i = 0; i < MAX_TRIES - 1; i++) await login("wrong");
    const res = await login("wrong");

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
    expect(res.body.error.retryAfter).toEqual(expect.any(Number));
  });

  it("should rotate the session through the refresh cookie and end it on logout", async () => {
    await seedAdmin();
    const first = await login(PASSWORD);
    const cookie = first.headers["set-cookie"];
    const refreshed = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookie);

    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.user.role).toBe("admin");

    const out = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", refreshed.headers["set-cookie"]);
    expect(out.status).toBe(204);

    const after = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", refreshed.headers["set-cookie"]);
    expect(after.status).toBe(401);
  });
});
