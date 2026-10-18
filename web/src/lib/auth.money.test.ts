import { describe, expect, it } from "vitest";
import { canSeeMoney, endSession, startSession, type Role } from "./auth";
import { queryClient } from "./queryClient";

const as = (role: Role): void => startSession({ accessToken: "t", user: { id: "u1", name: "Asha", role } });

describe("canSeeMoney", () => {
  it("should be true when the owner is signed in", () => {
    as("admin");
    expect(canSeeMoney()).toBe(true);
  });

  it.each(["manager", "store"] as const)("should be false when a %s is signed in", (role) => {
    as(role);
    expect(canSeeMoney()).toBe(false);
  });

  it("should be false when nobody is signed in", () => {
    endSession();
    expect(canSeeMoney()).toBe(false);
  });
});

describe("endSession", () => {
  it("should drop every cached query when the user signs out", () => {
    as("admin");
    queryClient.setQueryData(["insights", "dashboard"], { kpis: { stockValue: 120000 } });
    endSession();
    expect(queryClient.getQueryData(["insights", "dashboard"])).toBeUndefined();
  });
});
