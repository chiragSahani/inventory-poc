import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";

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

    const first = await login("wrong");
    const second = await login("wrong");
    const third = await login("wrong");
    const correct = await login("correct-password");

    expect(first.status).toBe(401);
    expect(first.body.error.triesLeft).toBe(2);
    expect(second.body.error.triesLeft).toBe(1);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("RATE_LIMITED");
    expect(third.body.error.retryAfter).toBe(300);
    expect(third.headers["retry-after"]).toBe("300");
    expect(correct.status).toBe(429);
  });
});
