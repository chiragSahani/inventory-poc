import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { bearer, uid } from "../test/route-helpers.js";

async function makeUser(active = true): Promise<string> {
  const user = await AppUser.create({
    name: "Mia",
    role: "manager",
    wa_phone: "919800000010",
    password_hash: "x",
    active,
  });
  return String(user._id);
}

describe("GET /api/me", () => {
  it("should return the profile, starting with id, name and role, when the token is valid", async () => {
    const id = await makeUser();
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", await bearer("admin", id));

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id, name: "Mia", role: "manager", firstName: "Mia", lastName: "" });
  });

  it("should return 401 when there is no token", async () => {
    const res = await request(app).get("/api/me");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("should return 401 when the token is bad", async () => {
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", "Bearer nope");

    expect(res.status).toBe(401);
  });

  it("should return 401 when the user is inactive", async () => {
    const id = await makeUser(false);
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", await bearer("manager", id));

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("should return 401 when the user does not exist", async () => {
    const res = await request(app)
      .get("/api/me")
      .set("Authorization", await bearer("manager", uid()));

    expect(res.status).toBe(401);
  });
});
