import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import type { Role } from "../types/auth.types.js";

const userId = new Types.ObjectId();
const auth = async (role: Role): Promise<string> => `Bearer ${await signToken(userId.toHexString(), role)}`;
const post = async (path: string, body: object, role: Role = "admin"): Promise<request.Response> =>
  request(app).post(path).set("Authorization", await auth(role)).send(body);

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const upload = async (file: Buffer, name: string, role: Role = "manager"): Promise<request.Response> =>
  request(app).post("/api/parts/images").set("Authorization", await auth(role)).attach("file", file, name);

describe("part pictures", () => {
  it("should store a picture, serve it back and keep its id on the part", async () => {
    const up = await upload(PNG, "pad.png");
    expect(up.status).toBe(201);
    const id = up.body.data.id as string;

    const created = await post("/api/parts", { price: 100, name: "Brake pad", imageIds: [id], gstRate: 18, hsn: "8708", unit: "set", moq: 4 });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ imageIds: [id], gstRate: 18, hsn: "8708", unit: "set", moq: 4 });

    const file = await request(app).get(`/api/parts/images/${id}`).set("Authorization", await auth("store"));
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toBe("image/png");
  });

  it("should refuse a file that is not a picture, whatever its name says", async () => {
    const res = await upload(Buffer.from("%PDF-1.4 fake"), "pad.png");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNSUPPORTED_FILE");
  });

  it("should not let a storekeeper add pictures", async () => {
    expect((await upload(PNG, "pad.png", "store")).status).toBe(403);
  });

  it("should refuse a part that names a picture that was never uploaded", async () => {
    const res = await post("/api/parts", { price: 100, name: "Brake pad", imageIds: [new Types.ObjectId().toHexString()] });
    expect(res.status).toBe(404);
  });

  it("should refuse more than five pictures, a bad HSN and a GST rate that is not a slab", async () => {
    const ids = Array.from({ length: 6 }, () => new Types.ObjectId().toHexString());
    expect((await post("/api/parts", { price: 100, name: "A", imageIds: ids })).status).toBe(400);
    expect((await post("/api/parts", { price: 100, name: "A", hsn: "12" })).status).toBe(400);
    expect((await post("/api/parts", { price: 100, name: "A", gstRate: 7 })).status).toBe(400);
  });
});

describe("part details on edit", () => {
  it("should set and clear the extra details", async () => {
    const part = (await post("/api/parts", { price: 100, name: "Filter", brand: "Bosch", compatible: ["JCB 3DX"] })).body.data;
    const set = await request(app)
      .patch(`/api/parts/${part.sku}`)
      .set("Authorization", await auth("manager"))
      .send({ brand: null, bin: "B3", maxStock: 40 });
    expect(set.status).toBe(200);
    expect(set.body.data.brand).toBeUndefined();
    expect(set.body.data).toMatchObject({ bin: "B3", maxStock: 40, compatible: ["JCB 3DX"] });
  });
});

describe("part department", () => {
  it("should save a department on create, change it, clear it, and refuse one not on the list", async () => {
    const made = await post("/api/parts", { price: 100, name: "Heald wire", department: "Loom" });
    expect(made.body.data.department).toBe("Loom");
    const patch = async (body: object): Promise<request.Response> =>
      request(app).patch(`/api/parts/${made.body.data.sku}`).set("Authorization", await auth("manager")).send(body);
    expect((await patch({ department: "Printing" })).body.data.department).toBe("Printing");
    expect((await patch({ department: null })).body.data.department).toBeUndefined();
    expect((await patch({ department: "Sales" })).status).toBe(400);
  });
});
