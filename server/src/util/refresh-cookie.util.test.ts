import type { Request } from "express";
import { describe, expect, it } from "vitest";

import {
  readRefreshCookie,
  refreshCookieOptions,
} from "./refresh-cookie.util.js";

const TOKEN = "a".repeat(43);
const reqWith = (cookie?: string): Request =>
  ({ headers: { cookie } }) as unknown as Request;

describe("refreshCookieOptions", () => {
  it("should set secure when secure is true", () => {
    expect(refreshCookieOptions(true).secure).toBe(true);
  });

  it("should not set secure when secure is false", () => {
    expect(refreshCookieOptions(false).secure).toBe(false);
  });

  it("should include maxAge only when given", () => {
    expect(refreshCookieOptions(false)).not.toHaveProperty("maxAge");
    expect(refreshCookieOptions(false, 1000).maxAge).toBe(1000);
  });
});

describe("readRefreshCookie", () => {
  it("should pick the value among several cookies", () => {
    expect(readRefreshCookie(reqWith(`a=1; refresh_token=${TOKEN}; b=2`))).toBe(
      TOKEN,
    );
  });

  it("should return null when the cookie is missing", () => {
    expect(readRefreshCookie(reqWith())).toBeNull();
    expect(readRefreshCookie(reqWith("a=1"))).toBeNull();
  });

  it("should return null when the format is wrong", () => {
    expect(readRefreshCookie(reqWith("refresh_token=short"))).toBeNull();
    expect(readRefreshCookie(reqWith(`refresh_token=${TOKEN}x`))).toBeNull();
    expect(
      readRefreshCookie(reqWith(`refresh_token=${"+".repeat(43)}`)),
    ).toBeNull();
  });
});
