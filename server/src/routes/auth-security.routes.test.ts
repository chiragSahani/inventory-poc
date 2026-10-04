import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { config } from "../lib/env.js";
import { AppUser } from "../models/AppUser.js";
import { bearer } from "../test/route-helpers.js";

describe("GET /api/auth/me", () => {
  it("should return the signed-in user when the token is valid", async () => {
    const user = await AppUser.create({
      name: "Mia",
      role: "admin",
      wa_phone: "919800000010",
      password_hash: "x",
      active: true,
    });
    const id = String(user._id);
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", await bearer("admin", id));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id, name: "Mia", role: "admin" });
  });

  it("should return 401 when there is no token", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});

describe("security headers and CORS", () => {
  it("should send helmet's security headers and hide the framework", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("should allow the web origin with credentials when it calls the API", async () => {
    const res = await request(app)
      .options("/api/auth/login")
      .set("Origin", config.WEB_ORIGIN)
      .set("Access-Control-Request-Method", "POST");

    expect(res.headers["access-control-allow-origin"]).toBe(config.WEB_ORIGIN);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("should only ever name the web origin, so other origins are blocked by the browser", async () => {
    const res = await request(app)
      .options("/api/auth/login")
      .set("Origin", "https://evil.example")
      .set("Access-Control-Request-Method", "POST");

    expect(res.headers["access-control-allow-origin"]).toBe(config.WEB_ORIGIN);
    expect(res.headers["access-control-allow-origin"]).not.toBe(
      "https://evil.example",
    );
    expect(res.headers["access-control-allow-origin"]).not.toBe("*");
  });
});
