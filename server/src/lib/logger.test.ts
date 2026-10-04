import { describe, expect, it } from "vitest";

import { createLogCapture } from "../test/log-capture.js";
import { buildLogger, logger } from "./logger.js";
import { runWithRequestContext } from "./request-context.js";

function capture(): ReturnType<typeof createLogCapture> {
  return createLogCapture();
}

describe("logger", () => {
  it("should be silent by default when running under test", () => {
    expect(logger.level).toBe("silent");
  });

  it("should redact every secret path", () => {
    const cap = capture();
    const log = buildLogger(cap.destination, "debug");
    log.info({
      req: {
        headers: { authorization: "Bearer abc", cookie: "refresh_token=abc" },
        body: { email: "a@b.c" },
      },
      res: { headers: { "set-cookie": "refresh_token=abc" } },
      headers: { authorization: "Bearer abc", cookie: "refresh_token=abc" },
      password: "pw-1",
      token: "tok-1",
      accessToken: "acc-1",
      refreshToken: "ref-1",
      refresh_token: "ref-2",
      secret: "sec-1",
      body: { code: "123456" },
      nested: { password: "pw-2", token: "tok-2", body: { code: "654321" } },
    });
    const text = cap.text();
    for (const leaked of [
      "Bearer abc",
      "refresh_token=abc",
      "a@b.c",
      "pw-1",
      "tok-1",
      "acc-1",
      "ref-1",
      "ref-2",
      "sec-1",
      "123456",
      "pw-2",
      "tok-2",
      "654321",
    ]) {
      expect(text).not.toContain(leaked);
    }
    expect(text).toContain("[redacted]");
  });

  it("should drop the key value from duplicate key errors", () => {
    const cap = capture();
    const log = buildLogger(cap.destination, "debug");
    const err = Object.assign(
      new Error("E11000 duplicate key error dup key: { email: 'x@y.z' }"),
      { code: 11000, keyValue: { email: "x@y.z" }, keyPattern: { email: 1 } },
    );
    log.error({ err }, "boom");
    const text = cap.text();
    expect(text).not.toContain("x@y.z");
    expect(text).not.toContain("keyValue");
    expect(text).toContain("E11000 duplicate key");
  });

  it("should add requestId inside a request context only", () => {
    const cap = capture();
    const log = buildLogger(cap.destination, "debug");
    runWithRequestContext("req-12345678", () => log.info("inside"));
    log.info("outside");
    const [inside, outside] = cap.lines();
    expect(inside?.requestId).toBe("req-12345678");
    expect(outside?.requestId).toBeUndefined();
  });

  it("should write exactly one line even with line separators in values", () => {
    const cap = capture();
    const log = buildLogger(cap.destination, "debug");
    log.info({ value: 'a\r\nb c d\n{"level":60}' }, "x\r\ny");
    expect(cap.lines()).toHaveLength(1);
    expect(cap.text().trimEnd().split("\n")).toHaveLength(1);
  });
});
