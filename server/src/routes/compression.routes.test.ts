import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { Part } from "../models/Part.js";

describe("response compression", () => {
  it("should gzip a large JSON list when the client accepts it, and send the same data", async () => {
    await Part.insertMany(Array.from({ length: 60 }, (_, i) => ({ _id: `SP-${i}`, name: `Hydraulic hose assembly ${i}` })));
    const auth = `Bearer ${await signToken("64b000000000000000000001", "admin")}`;
    const plain = await request(app).get("/api/parts?limit=60").set("Authorization", auth).set("Accept-Encoding", "identity");
    const zipped = await request(app).get("/api/parts?limit=60").set("Authorization", auth).set("Accept-Encoding", "gzip");
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(zipped.headers["content-encoding"]).toBe("gzip");
    expect(zipped.body.data.items).toEqual(plain.body.data.items);
  });
});
