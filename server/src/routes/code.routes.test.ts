import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.js";
import { sendMail } from "../lib/mailer.js";
import { AppUser } from "../models/AppUser.js";
import { LoginCode } from "../models/LoginCode.js";

vi.mock("../lib/mailer.js");

const EMAIL = "admin@example.com";

async function createUser(active = true): Promise<string> {
  const user = await AppUser.create({
    name: "Store Admin",
    role: "admin",
    wa_phone: "919800000001",
    email: EMAIL,
    password_hash: await bcrypt.hash("correct-password", 10),
    active,
  });
  return String(user._id);
}

async function sendAndReadCode(): Promise<string> {
  await request(app).post("/api/auth/code/send").send({ email: EMAIL });
  const text = vi.mocked(sendMail).mock.calls.at(-1)?.[0].text ?? "";
  return /Your code is (\d{6})\./.exec(text)?.[1] ?? "";
}

const verify = (code: string): request.Test =>
  request(app).post("/api/auth/code/verify").send({ email: EMAIL, code });

beforeEach(() => {
  vi.mocked(sendMail).mockReset();
});

describe("POST /api/auth/code/send", () => {
  it("should send one email and return 200 when the user is known", async () => {
    await createUser();
    const res = await request(app)
      .post("/api/auth/code/send")
      .send({ email: "Admin@Example.com" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sent: true });
    expect(sendMail).toHaveBeenCalledOnce();
    expect(vi.mocked(sendMail).mock.calls[0][0].to).toBe(EMAIL);
    expect(vi.mocked(sendMail).mock.calls[0][0].subject).toBe(
      "Your sign-in code",
    );
  });

  it("should return 200 and send nothing when the email is unknown", async () => {
    const res = await request(app)
      .post("/api/auth/code/send")
      .send({ email: "nobody@example.com" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sent: true });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("should send nothing when the user is inactive", async () => {
    await createUser(false);
    const res = await request(app)
      .post("/api/auth/code/send")
      .send({ email: EMAIL });

    expect(res.status).toBe(200);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("should not send again when asked twice within 30 seconds", async () => {
    await createUser();
    await request(app).post("/api/auth/code/send").send({ email: EMAIL });
    const res = await request(app)
      .post("/api/auth/code/send")
      .send({ email: EMAIL });

    expect(res.status).toBe(200);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("should return 400 when the email is malformed", async () => {
    const res = await request(app)
      .post("/api/auth/code/send")
      .send({ email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/auth/code/verify", () => {
  it("should return a token and user when the code is correct, and store only a hash", async () => {
    const id = await createUser();
    const code = await sendAndReadCode();
    const stored = await LoginCode.findOne({ email: EMAIL });
    expect(stored?.code_hash).toBeDefined();
    expect(stored?.code_hash).not.toContain(code);
    const res = await verify(code);

    expect(res.status).toBe(200);
    expect(String(res.headers["set-cookie"][0])).toMatch(/^refresh_token=/);
    expect(res.body.data.user).toEqual({
      id: expect.any(String),
      name: "Store Admin",
      role: "admin",
    });
    const { payload } = await jwtVerify(
      res.body.data.accessToken,
      new TextEncoder().encode(process.env.JWT_SECRET),
    );
    expect(payload.sub).toBe(id);
    expect(payload.role).toBe("admin");
  });

  it("should return 401 when the code is used a second time", async () => {
    await createUser();
    const code = await sendAndReadCode();
    await verify(code);
    const res = await verify(code);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CODE");
  });

  it("should return the same 401 for a wrong, missing and expired code", async () => {
    await createUser();
    const code = await sendAndReadCode();
    const wrong = await verify(code === "000000" ? "111111" : "000000");
    await LoginCode.updateOne(
      { email: EMAIL },
      { expires_at: new Date(Date.now() - 1000) },
    );
    const expired = await verify(code);
    await LoginCode.deleteMany({});
    const missing = await verify(code);

    expect(wrong.status).toBe(401);
    expect(wrong.body.error).toEqual({
      code: "INVALID_CODE",
      message: "That code isn't right. Try again.",
    });
    expect(expired.body).toEqual(wrong.body);
    expect(missing.body).toEqual(wrong.body);
  });

  it("should return 401 for the correct code after 5 wrong attempts", async () => {
    await createUser();
    const code = await sendAndReadCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      await verify(wrong);
    }
    const res = await verify(code);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CODE");
  });
});
