import { describe, expect, it } from "vitest";
import { friendlyMessage } from "./http";

describe("friendlyMessage", () => {
  it("should hide zod's developer wording when a field fails validation", () => {
    expect(friendlyMessage("VALIDATION_ERROR", "notes: Invalid input: expected string, received null")).toBe(
      "Some details aren't right. Check them and try again.",
    );
  });

  it("should hide zod's wording when the whole body is refused", () => {
    expect(friendlyMessage("VALIDATION_ERROR", ': Unrecognized key: "x"')).toBe("Some details aren't right. Check them and try again.");
  });

  it("should keep a sentence the server wrote for people, without the field name", () => {
    expect(friendlyMessage("VALIDATION_ERROR", "lines: Each part can appear only once.")).toBe("Each part can appear only once.");
    expect(friendlyMessage("CONFLICT", "That code is already used.")).toBe("That code is already used.");
  });
});
