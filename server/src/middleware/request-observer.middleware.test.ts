import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { acceptRequestId } from "./request-observer.middleware.js";

const UUID_RE = /^[0-9a-f-]{36}$/;

describe("acceptRequestId", () => {
  it("should keep a valid id", () => {
    expect(acceptRequestId("abc-12345_6.7:8")).toBe("abc-12345_6.7:8");
  });

  it.each([
    ["CRLF", "abcdefgh\r\nX-Evil: 1"],
    ["U+2028", "abcdefgh ijkl"],
    ["empty", ""],
    ["65 chars", "a".repeat(65)],
    ["spaces", "abcd efgh"],
    ["path traversal", "../../etc/passwd"],
    ["non-ASCII", "abcdefghé"],
    ["undefined", undefined],
  ])("should replace a hostile id (%s)", (_name, raw) => {
    const out = acceptRequestId(raw);
    expect(out).toMatch(UUID_RE);
  });
});

describe("X-Request-Id header", () => {
  it("should generate a UUID when none is sent", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.headers["x-request-id"]).toMatch(UUID_RE);
  });

  it("should echo a good inbound id", async () => {
    const res = await request(app)
      .get("/api/nope")
      .set("X-Request-Id", "client-req-0001");
    expect(res.headers["x-request-id"]).toBe("client-req-0001");
  });

  it("should replace a 100 char id", async () => {
    const res = await request(app)
      .get("/api/nope")
      .set("X-Request-Id", "a".repeat(100));
    expect(res.headers["x-request-id"]).toMatch(UUID_RE);
  });

  it("should be present on a 404 response", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toBeDefined();
  });
});
