import { randomBytes } from "node:crypto";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { bearer, uid } from "../test/route-helpers.js";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";
const KEYS = { p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };

const put = (auth: string, body: object) => request(app).put("/api/me/push").set("Authorization", auth).send(body);
const del = (auth: string, body: object) => request(app).delete("/api/me/push").set("Authorization", auth).send(body);

describe("/api/me/push", () => {
  it("should say phone alerts are off when the server has no keys", async () => {
    const res = await request(app).get("/api/me/push").set("Authorization", await bearer("store"));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ publicKey: null });
  });

  it("should need a signed-in user", async () => {
    expect((await put("Bearer nope", { endpoint: ENDPOINT, keys: KEYS })).status).toBe(401);
  });

  it("should move a phone to whoever signed in on it last", async () => {
    const first = uid();
    const second = uid();
    expect((await put(await bearer("store", first), { endpoint: ENDPOINT, keys: KEYS })).status).toBe(200);
    expect((await put(await bearer("manager", second), { endpoint: ENDPOINT, keys: KEYS })).status).toBe(200);
    const rows = await PushSubscription.find({ endpoint: ENDPOINT }).lean();
    expect(rows).toHaveLength(1);
    expect(String(rows[0]!.user_id)).toBe(second);
  });

  it("should only let a user remove their own phone", async () => {
    const owner = uid();
    await put(await bearer("store", owner), { endpoint: ENDPOINT, keys: KEYS });
    expect((await del(await bearer("store"), { endpoint: ENDPOINT })).status).toBe(200);
    expect(await PushSubscription.countDocuments()).toBe(1);
    expect((await del(await bearer("store", owner), { endpoint: ENDPOINT })).status).toBe(200);
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it.each([
    "https://10.122.0.2/push",
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://evilfcm.googleapis.com.example.com/x",
    "https://user:pw@web.push.apple.com/x",
    "not a url",
  ])("should refuse an address that isn't a browser push service: %s", async (endpoint) => {
    const res = await put(await bearer("store"), { endpoint, keys: KEYS });
    expect(res.status).toBe(400);
    expect(await PushSubscription.countDocuments()).toBe(0);
  });

  it.each(["https://web.push.apple.com/QJx", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x"])(
    "should accept the push services browsers use: %s",
    async (endpoint) => {
      expect((await put(await bearer("store"), { endpoint, keys: KEYS })).status).toBe(200);
    },
  );
});
