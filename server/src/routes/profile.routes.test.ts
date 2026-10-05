import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { AppUser } from "../models/AppUser.js";
import { PartImage } from "../models/PartImage.js";
import { RefreshToken } from "../models/RefreshToken.js";
import { Setting } from "../models/Setting.js";

const CHROME_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const PASSWORD = "Tr0ub4dour-horse";

async function makeUser(over: Record<string, unknown> = {}): Promise<{ id: string; email: string }> {
  const email = String(over.email ?? "asha.rao@accretion.test");
  const user = await AppUser.create({
    name: "Asha Rao",
    role: "manager",
    email,
    wa_phone: "919800000001",
    password_hash: await bcrypt.hash(PASSWORD, 4),
    ...over,
  });
  return { id: String(user._id), email };
}

interface Login {
  token: string;
  cookie: string;
  auth: string;
}

async function signIn(email: string, ua = CHROME_WINDOWS, password = PASSWORD): Promise<Login> {
  const res = await request(app).post("/api/auth/login").set("User-Agent", ua).send({ email, password, keepSignedIn: true });
  expect(res.status).toBe(200);
  const cookie = String(res.headers["set-cookie"][0]).split(";")[0] ?? "";
  return { token: res.body.data.accessToken, cookie, auth: `Bearer ${res.body.data.accessToken}` };
}

const get = (path: string, who: Login) => request(app).get(path).set("Authorization", who.auth);
const send = (method: "patch" | "post" | "put" | "delete", path: string, who: Login, body?: object) => {
  const req = request(app)[method](path).set("Authorization", who.auth);
  return body === undefined ? req : req.send(body);
};
const refresh = (who: Login) => request(app).post("/api/auth/refresh").set("Cookie", who.cookie);

describe("GET /api/me", () => {
  it("should return the profile, with the name split for an older single name, and the sign-in device", async () => {
    const { email } = await makeUser({ name: "Asha Kumari Rao" });
    const me = await signIn(email);
    const res = await get("/api/me", me);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      firstName: "Asha",
      lastName: "Kumari Rao",
      name: "Asha Kumari Rao",
      email,
      phone: "9800000001",
      role: "manager",
      hasAvatar: false,
      twoStep: false,
      preferences: { numberFormat: "indian", scanMode: "issue", sound: true, sidebar: "remember", density: "comfortable" },
    });
    expect(res.body.data.signIn.device).toBe("Chrome on Windows");
    expect(new Date(res.body.data.joinedAt).getTime()).toBeGreaterThan(0);
    expect(JSON.stringify(res.body)).not.toContain("password");
  });

  it("should show an Indian number as its ten digits", async () => {
    const { email } = await makeUser({ wa_phone: "919876543210" });
    expect((await get("/api/me", await signIn(email))).body.data.phone).toBe("9876543210");
  });
});

describe("PATCH /api/me", () => {
  it("should save the names and keep the single name in step", async () => {
    const { id, email } = await makeUser();
    const res = await send("patch", "/api/me", await signIn(email), { firstName: "Asha", lastName: "Sharma" });
    expect(res.body.data).toMatchObject({ firstName: "Asha", lastName: "Sharma", name: "Asha Sharma" });
    expect((await AppUser.findById(id))?.name).toBe("Asha Sharma");
  });

  it("should store a ten-digit phone with 91, and refuse a bad or taken one", async () => {
    const { id, email } = await makeUser();
    await makeUser({ email: "other@accretion.test", wa_phone: "919811111111" });
    const me = await signIn(email);
    const ok = await send("patch", "/api/me", me, { phone: "98765 43210" });
    expect(ok.body.data.phone).toBe("9876543210");
    expect((await AppUser.findById(id))?.wa_phone).toBe("919876543210");
    expect((await send("patch", "/api/me", me, { phone: "12345" })).status).toBe(400);
    const taken = await send("patch", "/api/me", me, { phone: "9811111111" });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe("PHONE_TAKEN");
  });

  it("should clear the phone only when there is an email to sign in with", async () => {
    const { email } = await makeUser();
    expect((await send("patch", "/api/me", await signIn(email), { phone: null })).status).toBe(200);
    const phoneOnly = await makeUser({ email: undefined, wa_phone: "919822222222" });
    const res = await request(app).post("/api/auth/login").send({ waPhone: "919822222222", password: PASSWORD });
    expect(res.status).toBe(200);
    const bad = await request(app).patch("/api/me").set("Authorization", `Bearer ${res.body.data.accessToken}`).send({ phone: null });
    expect(bad.status).toBe(400);
    expect(phoneOnly.id).toBeTruthy();
  });

  it("should set and clear the job title, and save one preference without touching the rest", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    expect((await send("patch", "/api/me", me, { jobTitle: "Store manager" })).body.data.jobTitle).toBe("Store manager");
    expect((await send("patch", "/api/me", me, { jobTitle: null })).body.data.jobTitle).toBeNull();
    const prefs = await send("patch", "/api/me", me, { preferences: { density: "compact", sound: false } });
    expect(prefs.body.data.preferences).toEqual({ numberFormat: "indian", scanMode: "issue", sound: false, sidebar: "remember", density: "compact" });
  });

  it("should refuse an empty body, an unknown field, a blank name and a bad preference", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    for (const body of [{}, { role: "admin" }, { firstName: "  " }, { preferences: { density: "huge" } }, { email: "x@y.com" }]) {
      expect((await send("patch", "/api/me", me, body)).status).toBe(400);
    }
  });

  it("should need a token", async () => {
    expect((await request(app).patch("/api/me").send({ firstName: "A" })).status).toBe(401);
  });
});

describe("POST /api/me/password", () => {
  it("should change the password, sign out the other devices and keep this one", async () => {
    const { email } = await makeUser();
    const here = await signIn(email, CHROME_WINDOWS);
    const phone = await signIn(email, SAFARI_IPHONE);
    const res = await send("post", "/api/me/password", here, { current: PASSWORD, next: "Brand-new-passphrase-9" });
    expect(res.status).toBe(200);
    expect((await refresh(phone)).status).toBe(401);
    expect((await refresh(here)).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email, password: PASSWORD })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email, password: "Brand-new-passphrase-9" })).status).toBe(200);
  });

  it("should say when the current password is wrong, and change nothing", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    const res = await send("post", "/api/me/password", me, { current: "nope-nope-nope", next: "Brand-new-passphrase-9" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("WRONG_PASSWORD");
    expect((await request(app).post("/api/auth/login").send({ email, password: PASSWORD })).status).toBe(200);
  });

  it.each([
    ["short", "Ab1!xyz", /at least 10/],
    ["your email", "asha.rao@accretion.test", /email/],
    ["part of your email", "xx-asha.rao-xx-1", /email/],
    ["a common one", "password123", /too common/],
    ["the same one", PASSWORD, /haven't used/],
  ])("should refuse %s", async (_name, next, message) => {
    const { email } = await makeUser();
    const res = await send("post", "/api/me/password", await signIn(email), { current: PASSWORD, next });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(message);
  });

  it("should slow down after five wrong tries", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    for (let i = 0; i < 5; i++) await send("post", "/api/me/password", me, { current: "wrong-wrong-1", next: "Brand-new-passphrase-9" });
    const res = await send("post", "/api/me/password", me, { current: PASSWORD, next: "Brand-new-passphrase-9" });
    expect(res.status).toBe(429);
  });
});

describe("sessions", () => {
  it("should list each signed-in device once, the newest first, with this one marked", async () => {
    const { email } = await makeUser();
    const laptop = await signIn(email, CHROME_WINDOWS);
    await refresh(laptop);
    await signIn(email, SAFARI_IPHONE);
    const res = await get("/api/me/sessions", laptop);
    expect(res.body.data).toHaveLength(2);
    const byDevice = Object.fromEntries(res.body.data.map((s: { device: string }) => [s.device, s]));
    expect(byDevice["Chrome on Windows"]).toMatchObject({ current: true, kind: "desktop" });
    expect(byDevice["Safari on iOS"]).toMatchObject({ current: false, kind: "mobile" });
  });

  it("should sign out one other device, never this one, and never someone else's", async () => {
    const mine = await makeUser();
    const other = await makeUser({ email: "boss@accretion.test", wa_phone: "919833333333" });
    const laptop = await signIn(mine.email);
    const phone = await signIn(mine.email, SAFARI_IPHONE);
    const theirs = await signIn(other.email);
    const list = (await get("/api/me/sessions", laptop)).body.data as { id: string; current: boolean }[];
    const phoneId = list.find((s) => !s.current)?.id ?? "";
    const theirId = ((await get("/api/me/sessions", theirs)).body.data as { id: string }[])[0]?.id ?? "";
    expect((await send("delete", `/api/me/sessions/${list.find((s) => s.current)?.id}`, laptop)).status).toBe(400);
    expect((await send("delete", `/api/me/sessions/${theirId}`, laptop)).status).toBe(404);
    expect((await send("delete", `/api/me/sessions/${phoneId}`, laptop)).status).toBe(200);
    expect((await refresh(phone)).status).toBe(401);
    expect((await refresh(theirs)).status).toBe(200);
    expect((await send("delete", `/api/me/sessions/${phoneId}`, laptop)).status).toBe(404);
  });

  it("should sign out every other device at once", async () => {
    const { email } = await makeUser();
    const laptop = await signIn(email);
    const phone = await signIn(email, SAFARI_IPHONE);
    const tablet = await signIn(email, SAFARI_IPHONE);
    expect((await send("delete", "/api/me/sessions", laptop)).status).toBe(200);
    expect((await refresh(phone)).status).toBe(401);
    expect((await refresh(tablet)).status).toBe(401);
    expect((await get("/api/me/sessions", laptop)).body.data).toHaveLength(1);
  });

  it("should keep the device it started from when the token is renewed", async () => {
    const { email } = await makeUser();
    const me = await signIn(email, CHROME_WINDOWS);
    const renewed = await request(app).post("/api/auth/refresh").set("Cookie", me.cookie).set("User-Agent", SAFARI_IPHONE);
    expect(renewed.status).toBe(200);
    const rows = await RefreshToken.find({ family_id: { $exists: true } });
    expect(new Set(rows.map((r) => r.user_agent)).size).toBe(1);
  });
});

describe("notifications", () => {
  it("should start with everything on, save a change, and a daily summary time", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    const first = await get("/api/me/notifications", me);
    expect(first.body.data.dailySummary).toBe("off");
    expect(Object.values(first.body.data.inApp)).toEqual([true, true, true, true, true, true]);
    const saved = await send("patch", "/api/me/notifications", me, { inApp: { low_stock: false }, dailySummary: "08:00" });
    expect(saved.body.data.inApp.low_stock).toBe(false);
    expect(saved.body.data.inApp.request_created).toBe(true);
    expect(saved.body.data.dailySummary).toBe("08:00");
    expect((await get("/api/me/notifications", me)).body.data.inApp.low_stock).toBe(false);
  });

  it("should refuse an unknown event or time", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    expect((await send("patch", "/api/me/notifications", me, { inApp: { nope: true } })).status).toBe(400);
    expect((await send("patch", "/api/me/notifications", me, { dailySummary: "03:00" })).status).toBe(400);
  });
});

describe("store settings", () => {
  const body = { name: "Accretion Industries", gstin: "09ABCDE1234F1Z5", address: "Kashipur", deadStockDays: 120, serviceLevel: 97 };

  it("should show defaults, let only the owner save, and let a manager read", async () => {
    const owner = await signIn((await makeUser({ role: "admin" })).email);
    const manager = await signIn((await makeUser({ email: "m@accretion.test", wa_phone: "919844444444" })).email);
    const store = await signIn((await makeUser({ email: "s@accretion.test", role: "store", wa_phone: "919855555555" })).email);
    expect((await get("/api/store", owner)).body.data).toEqual({ name: "Accretion Industries", gstin: null, address: null, deadStockDays: 180, serviceLevel: 95 });
    expect((await send("put", "/api/store", manager, body)).status).toBe(403);
    expect((await get("/api/store", manager)).status).toBe(200);
    expect((await get("/api/store", store)).status).toBe(403);
    expect((await send("put", "/api/store", owner, body)).body.data).toEqual(body);
    expect((await get("/api/store", manager)).body.data.deadStockDays).toBe(120);
    expect(await Setting.countDocuments({ _id: "store" })).toBe(1);
  });

  it("should check the name, GSTIN and numbers", async () => {
    const owner = await signIn((await makeUser({ role: "admin" })).email);
    for (const bad of [{ ...body, name: "" }, { ...body, gstin: "123" }, { ...body, deadStockDays: 0 }, { ...body, serviceLevel: 100 }, { ...body, extra: 1 }]) {
      expect((await send("put", "/api/store", owner, bad)).status).toBe(400);
    }
  });
});

describe("delete account and transfer owner", () => {
  it("should end a manager's access but keep the record under their name", async () => {
    const { id, email } = await makeUser();
    const me = await signIn(email);
    expect((await send("delete", "/api/me", me, { confirm: "delete" })).status).toBe(400);
    expect((await send("delete", "/api/me", me, { confirm: "DELETE" })).status).toBe(200);
    const row = await AppUser.findById(id);
    expect(row?.active).toBe(false);
    expect(row?.name).toBe("Asha Rao");
    expect((await request(app).post("/api/auth/login").send({ email, password: PASSWORD })).status).toBe(401);
    expect((await refresh(me)).status).toBe(401);
  });

  it("should not let the only owner go, but allow it when there is a second owner", async () => {
    const first = await makeUser({ role: "admin" });
    const me = await signIn(first.email);
    const refused = await send("delete", "/api/me", me, { confirm: "DELETE" });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("LAST_ADMIN");
    await makeUser({ email: "second@accretion.test", role: "admin", wa_phone: "919866666666" });
    expect((await send("delete", "/api/me", me, { confirm: "DELETE" })).status).toBe(200);
  });

  it("should hand the owner role to an active manager, with the password, and become a manager", async () => {
    const owner = await makeUser({ role: "admin" });
    const target = await makeUser({ email: "m@accretion.test", wa_phone: "919877777777" });
    const clerk = await makeUser({ email: "s@accretion.test", role: "store", wa_phone: "919888888888" });
    const me = await signIn(owner.email);
    const post = (userId: string, password = PASSWORD) => send("post", "/api/me/transfer-admin", me, { userId, password });
    expect((await post(target.id, "wrong-password")).status).toBe(400);
    expect((await post(clerk.id)).status).toBe(400);
    expect((await post(owner.id)).status).toBe(400);
    expect((await post(target.id)).status).toBe(200);
    expect((await AppUser.findById(target.id))?.role).toBe("admin");
    expect((await AppUser.findById(owner.id))?.role).toBe("manager");
  });

  it("should keep transfer for the owner", async () => {
    const manager = await signIn((await makeUser()).email);
    expect((await send("post", "/api/me/transfer-admin", manager, { userId: "a".repeat(24), password: PASSWORD })).status).toBe(403);
  });
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x40, 0, 0, 0]), Buffer.from("WEBP"), Buffer.alloc(64)]);

describe("profile photo", () => {
  const upload = (who: Login, file: Buffer, name = "me.png") => request(app).post("/api/me/avatar").set("Authorization", who.auth).attach("file", file, name);

  it("should store a photo, show it on the profile, and serve it back with its type", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    expect((await get("/api/me/avatar", me)).status).toBe(404);
    expect((await upload(me, WEBP, "me.webp")).status).toBe(200);
    expect((await get("/api/me", me)).body.data.hasAvatar).toBe(true);
    const img = await get("/api/me/avatar", me).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(img.headers["content-type"]).toContain("image/webp");
    expect((img.body as Buffer).equals(WEBP)).toBe(true);
  });

  it("should replace the old photo and delete it, and remove the photo on request", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    await PartImage.deleteMany({});
    await upload(me, PNG);
    await upload(me, WEBP, "next.webp");
    expect(await PartImage.countDocuments()).toBe(1);
    expect((await send("delete", "/api/me/avatar", me)).status).toBe(200);
    expect(await PartImage.countDocuments()).toBe(0);
    expect((await get("/api/me", me)).body.data.hasAvatar).toBe(false);
    expect((await send("delete", "/api/me/avatar", me)).status).toBe(200);
  });

  it("should go by the file's bytes, not its name, and refuse big or missing files", async () => {
    const { email } = await makeUser();
    const me = await signIn(email);
    expect((await upload(me, Buffer.from("<svg onload=alert(1)/>"), "me.png")).status).toBe(400);
    expect((await upload(me, Buffer.alloc(6 * 1024 * 1024, 1), "me.png")).status).toBe(413);
    expect((await request(app).post("/api/me/avatar").set("Authorization", me.auth)).status).toBe(400);
    expect((await request(app).post("/api/me/avatar").attach("file", PNG, "me.png")).status).toBe(401);
  });
});

describe("GET /api/store/services", () => {
  it("should report the invoice mailbox to the owner and managers, never to a storekeeper", async () => {
    const owner = await signIn((await makeUser({ role: "admin" })).email);
    const store = await signIn((await makeUser({ email: "s@accretion.test", role: "store", wa_phone: "919855555556" })).email);
    const res = await get("/api/store/services", owner);
    expect(res.status).toBe(200);
    expect(res.body.data.mailbox).toMatchObject({ configured: false, connected: false, lastCheckedAt: null, address: null });
    expect((await get("/api/store/services", store)).status).toBe(403);
  });
});
