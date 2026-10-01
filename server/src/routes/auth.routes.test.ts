import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";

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
    const token: string = res.body.data.token;
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(process.env.JWT_SECRET),
    );
    expect(payload.role).toBe("admin");
    expect(payload.sub).toBeDefined();
    expect(res.body.data.user).toEqual({ name: "Store Admin", role: "admin" });
  });

  it("should return 200 when logging in by email", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "Admin@Example.com", password: "correct-password" });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({ name: "Store Admin", role: "admin" });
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

  it("should return 429 after repeated failed attempts", async () => {
    await createUser();
    for (let i = 0; i < 10; i += 1) {
      await request(app)
        .post("/api/auth/login")
        .send({ waPhone: "919800000001", password: "wrong-password" });
    }
    const res = await request(app)
      .post("/api/auth/login")
      .send({ waPhone: "919800000001", password: "wrong-password" });

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
  });
});
