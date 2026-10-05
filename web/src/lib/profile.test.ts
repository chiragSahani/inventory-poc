import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, VIEW, checkFile, clampCrop, placement } from "./avatarCrop";
import {
  isScannerBurst,
  memberSince,
  passwordChecks,
  passwordStrength,
  personalBody,
  personalChanged,
  storeBody,
  storeChanged,
  storeValuesOf,
  validatePersonal,
  validateStore,
} from "./profile";

describe("password rules", () => {
  it("should check length, your email and common passwords, as the checklist shows them", () => {
    const ids = (next: string, email: string | null = "asha.rao@accretion.test"): string[] => passwordChecks(next, email).filter((c) => !c.ok).map((c) => c.id);
    expect(ids("")).toEqual(["length", "email", "common"]);
    expect(ids("short")).toEqual(["length"]);
    expect(ids("password123")).toEqual(["common"]);
    expect(ids("xx-asha.rao-xx")).toEqual(["email"]);
    expect(ids("grey-lorry-parks")).toEqual([]);
  });

  it("should not call a short email name a match, so a password is not refused for containing 'a'", () => {
    expect(passwordChecks("grey-lorry-parks", "a@x.com").every((c) => c.ok)).toBe(true);
  });

  it("should call a password weak when a rule fails, fair when they pass, strong from 14 characters", () => {
    expect(passwordStrength("short", null)).toBe("weak");
    expect(passwordStrength("grey-lorry-9", null)).toBe("fair");
    expect(passwordStrength("grey-lorry-parks-here", null)).toBe("strong");
  });
});

describe("personal information", () => {
  const base = { firstName: "Asha", lastName: "Rao", phone: "9800000001", jobTitle: "" };

  it("should ask for both names, and a phone of 10 digits or with a country code", () => {
    expect(validatePersonal(base)).toEqual({});
    expect(validatePersonal({ ...base, firstName: " ", lastName: "" })).toEqual({ firstName: "Enter your first name.", lastName: "Enter your last name." });
    expect(validatePersonal({ ...base, phone: "12345" }).phone).toBeTruthy();
    expect(validatePersonal({ ...base, phone: "98765 43210" })).toEqual({});
    expect(validatePersonal({ ...base, phone: "" })).toEqual({});
  });

  it("should tell a real change from spacing, and send an empty phone or title as null", () => {
    expect(personalChanged(base, { ...base, firstName: " Asha " })).toBe(false);
    expect(personalChanged(base, { ...base, phone: "98000 00001" })).toBe(false);
    expect(personalChanged(base, { ...base, jobTitle: "Store manager" })).toBe(true);
    expect(personalBody({ ...base, phone: "", jobTitle: "" })).toEqual({ firstName: "Asha", lastName: "Rao", phone: null, jobTitle: null });
  });

  it("should write the join date as month and year", () => {
    expect(memberSince("2026-09-12T08:00:00.000Z")).toBe("Sep 2026");
  });
});

describe("store settings", () => {
  const store = { name: "Accretion Industries", gstin: "09ABCDE1234F1Z5", address: null, deadStockDays: 180, serviceLevel: 95 };

  it("should check the name, the GSTIN and the number of days", () => {
    expect(validateStore(storeValuesOf(store))).toEqual({});
    expect(validateStore({ ...storeValuesOf(store), name: "", gstin: "123", deadStockDays: "0" })).toEqual({
      name: "Enter the store name.",
      gstin: "GSTIN should be 15 characters, like 27ABCDE1234F1Z5.",
      deadStockDays: "Use a whole number of days, from 1 to 3650.",
    });
    expect(validateStore({ ...storeValuesOf(store), gstin: "", deadStockDays: "3651" }).deadStockDays).toBeTruthy();
    expect(validateStore({ ...storeValuesOf(store), gstin: "09abcde1234f1z5" })).toEqual({});
  });

  it("should round-trip the values, upper-casing the GSTIN and sending days as a number", () => {
    const values = { ...storeValuesOf(store), gstin: "09abcde1234f1z5", address: " ", deadStockDays: " 90 " };
    expect(storeBody(values)).toEqual({ ...store, deadStockDays: 90, address: null });
    expect(storeChanged(storeValuesOf(store), { ...storeValuesOf(store), gstin: "09abcde1234f1z5" })).toBe(false);
    expect(storeChanged(storeValuesOf(store), { ...storeValuesOf(store), serviceLevel: 99 })).toBe(true);
  });
});

describe("scanner burst", () => {
  it("should call fast, steady characters a scanner and slow ones typing", () => {
    expect(isScannerBurst([0, 5, 10, 16, 21, 27])).toBe(true);
    expect(isScannerBurst([0, 150, 310, 450, 620])).toBe(false);
    expect(isScannerBurst([0, 5, 10])).toBe(false);
    expect(isScannerBurst([0, 5, 10, 15, 400, 405])).toBe(false);
  });
});

describe("photo crop", () => {
  it("should accept JPG, PNG and WebP up to 5 MB and say why otherwise", () => {
    expect(checkFile({ type: "image/png", size: 1000 })).toBeNull();
    expect(checkFile({ type: "image/webp", size: 5 * 1024 * 1024 })).toBeNull();
    expect(checkFile({ type: "application/pdf", size: 10 })).toBe("Use a JPG, PNG or WebP photo.");
    expect(checkFile({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 })).toBe("Use a photo under 5 MB.");
  });

  it("should make the photo just cover the square at zoom 1, whatever its shape", () => {
    const wide = placement(400, 200, { zoom: 1, x: 0, y: 0 });
    expect(wide.dh).toBeCloseTo(VIEW);
    expect(wide.dw).toBeCloseTo(VIEW * 2);
    const tall = placement(200, 400, { zoom: 1, x: 0, y: 0 });
    expect(tall.dw).toBeCloseTo(VIEW);
    expect(tall.dh).toBeCloseTo(VIEW * 2);
  });

  it("should never let the photo be moved off the edge, or zoomed past the limits", () => {
    const moved = clampCrop(400, 200, { zoom: 1, x: 9999, y: 9999 });
    expect(moved.x).toBeCloseTo(VIEW / 2);
    expect(moved.y).toBe(0);
    expect(clampCrop(200, 200, { zoom: 9, x: 0, y: 0 }).zoom).toBe(MAX_ZOOM);
    expect(clampCrop(200, 200, { zoom: 0.2, x: 0, y: 0 }).zoom).toBe(MIN_ZOOM);
    const p = placement(400, 200, { zoom: 1, x: 9999, y: 0 });
    expect(p.dx).toBeCloseTo(0);
  });

  it("should allow more movement when zoomed in", () => {
    expect(clampCrop(200, 200, { zoom: 2, x: 9999, y: 0 }).x).toBeCloseTo(VIEW / 2);
    expect(clampCrop(200, 200, { zoom: 1, x: 9999, y: 0 }).x).toBe(0);
  });
});
