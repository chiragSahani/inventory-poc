import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { MAX_TRIES } from "../services/login-lockout.service.js";

const post = (body: Record<string, unknown>): request.Test =>
  request(app).post("/api/auth/login").send(body);

describe("login over HTTP", () => {
  it("should map email case and whitespace to one lockout counter", async () => {
    await AppUser.create({
      name: "Known",
      role: "store",
      wa_phone: "919800000055",
      email: "known@example.com",
      password_hash: await bcrypt.hash("correct-password", 10),
      active: true,
    });
    const a = await post({ email: "known@example.com", password: "bad" });
    const b = await post({ email: "  KNOWN@Example.com ", password: "bad" });
    const c = await post({
      email: "Known@example.com",
      password: "correct-password",
    });

    expect(a.body.error.triesLeft).toBe(MAX_TRIES - 1);
    expect(b.body.error.triesLeft).toBe(MAX_TRIES - 2);
    expect(c.status).toBe(200);
  });

  it("should expose the 5-per-IP login limiter on login responses", async () => {
    const res = await post({ email: "nobody@example.com", password: "bad" });

    expect(res.headers["ratelimit-limit"]).toBe("5");
  });
});
