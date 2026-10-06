import { Types } from "mongoose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { sendMail } from "../lib/mailer.js";
import { AppUser } from "../models/AppUser.js";
import { RefreshToken } from "../models/RefreshToken.js";
import type { Role } from "../types/auth.types.js";

vi.mock("../lib/mailer.js");

const meId = new Types.ObjectId();
const call = async (
  method: "get" | "post" | "patch",
  path: string,
  role: Role = "admin",
  body?: object,
): Promise<request.Response> => {
  const req = request(app)[method](path).set(
    "Authorization",
    `Bearer ${await signToken(meId.toHexString(), role)}`,
  );
  return body ? req.send(body) : req;
};

async function user(name: string, role: Role, extra: Record<string, unknown> = {}): Promise<string> {
  const doc = await AppUser.create({ name, role, email: `${name.split(" ")[0]!.toLowerCase()}@x.in`, password_hash: "x", ...extra });
  return String(doc._id);
}

const mailedToken = (): string => {
  const text = vi.mocked(sendMail).mock.calls.at(-1)?.[0].text ?? "";
  return /\/invite\/([\w-]+)/.exec(text)?.[1] ?? "";
};

beforeEach(() => {
  vi.mocked(sendMail).mockReset().mockResolvedValue(undefined);
});

describe("GET /api/users", () => {
  it("should give the owner the people who sign in, with role, status and counts, but no mechanics", async () => {
    await AppUser.create({ _id: meId, name: "Asha Rao", role: "admin", email: "asha@x.in", password_hash: "x" });
    await user("Meena Manager", "manager", { last_active_at: new Date("2026-10-01T10:00:00Z") });
    await user("Sam Store", "store");
    await user("Gone Store", "store", { active: false });
    await user("Rahul Verma", "mechanic");

    const all = await call("get", "/api/users");
    expect(all.status).toBe(200);
    expect(all.body.data.map((u: { name: string; status: string }) => [u.name, u.status])).toEqual([
      ["Asha Rao", "active"],
      ["Gone Store", "disabled"],
      ["Meena Manager", "active"],
      ["Sam Store", "active"],
    ]);
    expect(all.body.meta.totals).toEqual({ all: 4, manager: 1, store: 2 });

    const found = await call("get", "/api/users?role=manager&q=meena");
    expect(found.body.data).toEqual([
      expect.objectContaining({ name: "Meena Manager", email: "meena@x.in", role: "manager", lastActiveAt: "2026-10-01T10:00:00.000Z" }),
    ]);
  });

  it("should keep giving active mechanics to the Issue to picker, for the owner too", async () => {
    await user("Rahul Verma", "mechanic");
    await user("Gone Mech", "mechanic", { active: false });
    const res = await call("get", "/api/users?role=mechanic", "store");
    expect(res.body.data.map((u: { name: string }) => u.name)).toEqual(["Rahul Verma"]);
    const owner = await call("get", "/api/users?role=mechanic", "admin");
    expect(owner.body.data.map((u: { name: string }) => u.name)).toEqual(["Rahul Verma"]);
    expect((await call("get", "/api/users", "store")).status).toBe(400);
  });
});

describe("POST /api/users/invite and accepting the invite", () => {
  it("should create an invited user, email a link, and let them set a password and sign in", async () => {
    const res = await call("post", "/api/users/invite", "admin", { name: "Priya Shah", email: "Priya@X.in", role: "store" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "Priya Shah", email: "priya@x.in", role: "store", status: "invited" });
    expect(vi.mocked(sendMail)).toHaveBeenCalledWith(expect.objectContaining({ to: "priya@x.in" }));

    const token = mailedToken();
    const accepted = await request(app).post("/api/auth/invite/accept").send({ token, password: "spanner-42" });
    expect(accepted.status).toBe(200);
    const login = await request(app).post("/api/auth/login").send({ email: "priya@x.in", password: "spanner-42" });
    expect(login.status).toBe(200);
    const again = await request(app).post("/api/auth/invite/accept").send({ token, password: "spanner-43" });
    expect(again.body.error.code).toBe("INVITE_INVALID");
  });

  it("should refuse an email that is already used and a link older than 7 days", async () => {
    await user("Rahul Verma", "store");
    const dup = await call("post", "/api/users/invite", "admin", { name: "R V", email: "rahul@x.in", role: "store" });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatchObject({ code: "EMAIL_TAKEN" });

    await call("post", "/api/users/invite", "admin", { name: "Old Invite", email: "old@x.in", role: "manager" });
    await AppUser.updateOne({ email: "old@x.in" }, { $set: { invite_expires_at: new Date(Date.now() - 1000) } });
    const late = await request(app).post("/api/auth/invite/accept").send({ token: mailedToken(), password: "spanner-42" });
    expect(late.status).toBe(400);
  });

  it("should not keep the user when the invite email can't be sent", async () => {
    vi.mocked(sendMail).mockRejectedValueOnce(new Error("smtp down"));
    const res = await call("post", "/api/users/invite", "admin", { name: "Priya Shah", email: "priya@x.in", role: "store" });
    expect(res.status).toBe(502);
    expect(await AppUser.countDocuments({ email: "priya@x.in" })).toBe(0);
  });

  it("should say email isn't set up, and keep no user, when the server has no mail settings", async () => {
    vi.mocked(sendMail).mockRejectedValueOnce(Object.assign(new Error("no settings"), { code: "MAIL_NOT_CONFIGURED" }));
    const res = await call("post", "/api/users/invite", "admin", { name: "Priya Shah", email: "priya@x.in", role: "store" });
    expect(res.status).toBe(503);
    expect(res.body.error).toMatchObject({ code: "MAIL_NOT_SET_UP" });
    expect(await AppUser.countDocuments({ email: "priya@x.in" })).toBe(0);
  });

  it("should let only the owner invite, and never a second owner", async () => {
    expect((await call("post", "/api/users/invite", "manager", { name: "A", email: "a@x.in", role: "store" })).status).toBe(403);
    expect((await call("post", "/api/users/invite", "admin", { name: "A", email: "a@x.in", role: "admin" })).status).toBe(400);
  });
});

describe("POST /api/users/:id/resend", () => {
  it("should send a new link that replaces the old one", async () => {
    await call("post", "/api/users/invite", "admin", { name: "Priya Shah", email: "priya@x.in", role: "store" });
    const first = mailedToken();
    const id = String((await AppUser.findOne({ email: "priya@x.in" }))!._id);
    const res = await call("post", `/api/users/${id}/resend`);
    expect(res.body.data.message).toBe("Invite sent again to priya@x.in.");
    const old = await request(app).post("/api/auth/invite/accept").send({ token: first, password: "spanner-42" });
    expect(old.status).toBe(400);
    const fresh = await request(app).post("/api/auth/invite/accept").send({ token: mailedToken(), password: "spanner-42" });
    expect(fresh.status).toBe(200);
  });
});

describe("PATCH /api/users/:id", () => {
  it("should never change or disable the owner, nor make anyone owner", async () => {
    const owner = await user("Boss Owner", "admin");
    const off = await call("patch", `/api/users/${owner}`, "admin", { disabled: true });
    expect(off.status).toBe(409);
    expect(off.body.error.code).toBe("OWNER_LOCKED");
    expect((await call("patch", `/api/users/${owner}`, "admin", { role: "manager" })).status).toBe(409);

    const sam = await user("Sam Store", "store");
    expect((await call("patch", `/api/users/${sam}`, "admin", { role: "admin" })).status).toBe(400);
    const ok = await call("patch", `/api/users/${sam}`, "admin", { role: "manager" });
    expect(ok.body.data).toMatchObject({ message: "Sam Store is now a manager.", user: { role: "manager" } });
  });

  it("should not let you change your own account", async () => {
    await AppUser.create({ _id: meId, name: "Me", role: "admin", email: "me@x.in", password_hash: "x" });
    expect((await call("patch", `/api/users/${meId.toHexString()}`, "admin", { disabled: true })).status).toBe(403);
  });

  it("should sign a disabled user out everywhere and let them back in when enabled", async () => {
    const rahul = await user("Rahul Verma", "store");
    await RefreshToken.create({ token_hash: "h", user_id: rahul, family_id: "f", keep_signed_in: false, expires_at: new Date(Date.now() + 60_000) });
    const off = await call("patch", `/api/users/${rahul}`, "admin", { disabled: true });
    expect(off.body.data).toMatchObject({ message: "Rahul Verma is disabled and signed out.", user: { status: "disabled" } });
    expect((await RefreshToken.findOne({ user_id: rahul }))?.revoked_at).toBeInstanceOf(Date);
    const on = await call("patch", `/api/users/${rahul}`, "admin", { disabled: false });
    expect(on.body.data.user.status).toBe("active");
  });
});
