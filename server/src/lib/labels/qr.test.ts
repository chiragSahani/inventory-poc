import { describe, expect, it } from "vitest";

import { darkRuns, qrMatrix } from "./qr.js";

describe("darkRuns", () => {
  it("should expand to exactly the dark cells", () => {
    const matrix = qrMatrix("SP-0001");
    const cells = new Set<string>();
    for (const r of darkRuns(matrix)) {
      for (let i = 0; i < r.len; i++) cells.add(`${r.row},${r.col + i}`);
    }
    let dark = 0;
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.get(row, col)) {
          dark++;
          expect(cells.has(`${row},${col}`)).toBe(true);
        }
      }
    }
    expect(cells.size).toBe(dark);
  });
});
