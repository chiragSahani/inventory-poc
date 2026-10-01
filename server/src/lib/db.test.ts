import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { withTransaction } from "./db.js";

describe("withTransaction", () => {
  it("should roll back the insert when the callback throws", async () => {
    await expect(
      withTransaction(async (session) => {
        await Part.create([{ _id: "P-1", name: "Bearing" }], { session });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(Part.countDocuments()).resolves.toBe(0);
  });
});
