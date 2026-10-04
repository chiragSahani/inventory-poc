import { describe, expect, it } from "vitest";
import { userActions, type UserRow } from "./users";

const user = (overrides: Partial<UserRow> = {}): UserRow => ({
  id: "u2",
  name: "Sam Store",
  email: "sam@x.in",
  role: "store",
  status: "active",
  lastActiveAt: null,
  ...overrides,
});

describe("owner rule", () => {
  it("should offer nothing on the owner's row: the one owner can't be demoted or disabled", () => {
    expect(userActions(user({ role: "admin" }), "me")).toEqual([]);
  });

  it("should offer nothing on your own row", () => {
    expect(userActions(user({ id: "me", role: "manager" }), "me")).toEqual([]);
  });
});

describe("userActions", () => {
  it("should offer role, password reset and disable for an active manager or storekeeper", () => {
    expect(userActions(user({ role: "manager" }), "me")).toEqual(["role", "reset", "disable"]);
  });

  it("should offer Enable for a disabled user and no password reset for an invite", () => {
    expect(userActions(user({ status: "disabled" }), "me")).toEqual(["role", "enable"]);
    expect(userActions(user({ status: "invited" }), "me")).toEqual(["role", "disable"]);
  });
});
