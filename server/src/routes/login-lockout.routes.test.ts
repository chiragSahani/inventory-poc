import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { LOCK_SECONDS, MAX_TRIES } from "../services/login-lockout.service.js";

const login = (password: string): request.Test =>
  request(app)
    .post("/api/auth/login")
    .send({ email: "admin@example.com", password });

describe("login lockout over HTTP", () => {
  it("should count down tries, lock with retryAfter, and refuse the correct password while locked", async () => {
    await AppUser.create({
      name: "Store Admin",
      role: "admin",
      wa_phone: "919800000001",
      email: "admin@example.com",
      password_hash: await bcrypt.hash("correct-password", 10),
      active: true,
    });

    const attempts: request.Response[] = [];
    for (let i = 0; i < MAX_TRIES; i++) attempts.push(await login("wrong"));
    const correct = await login("correct-password");
    const last = attempts[MAX_TRIES - 1]!;

    expect(attempts[0]!.status).toBe(401);
    expect(attempts[0]!.body.error.triesLeft).toBe(MAX_TRIES - 1);
    expect(attempts[1]!.body.error.triesLeft).toBe(MAX_TRIES - 2);
    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe("RATE_LIMITED");
    expect(last.body.error.retryAfter).toBe(LOCK_SECONDS);
    expect(last.headers["retry-after"]).toBe(String(LOCK_SECONDS));
    expect(correct.status).toBe(429);
  });
});
