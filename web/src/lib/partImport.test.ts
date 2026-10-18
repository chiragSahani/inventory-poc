import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { server } from "../test/server";
import { autoMatch } from "./partColumns";
import { CHUNK, SheetError, UNREADABLE, findHeader, importCount, templateBook, parseSheet, runImport, withoutProblems, type SheetRow } from "./partImport";

function file(rows: unknown[][], name = "parts.xlsx"): File {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  const data = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([data], name);
}

describe("parseSheet", () => {
  it("should find the header and number rows like Excel", async () => {
    const sheet = await parseSheet(file([["Stock list"], [], ["Part name", "Qty"], ["Seal", 4], [], ["Pin", "ten"]]));
    expect(sheet.headers).toEqual(["Part name", "Qty"]);
    expect(sheet.rows).toEqual([
      { row: 4, cells: ["Seal", 4] },
      { row: 6, cells: ["Pin", "ten"] },
    ]);
    expect(sheet.sheetName).toBe("Sheet1");
  });

  it("should read a csv file", async () => {
    const sheet = await parseSheet(new File(["Name,Qty\nSeal,4\n"], "parts.csv"));
    expect(sheet.rows).toEqual([{ row: 2, cells: ["Seal", 4] }]);
    expect(autoMatch(sheet.headers)).toMatchObject({ name: 0, qty: 1 });
  });

  it("should refuse files it cannot read, with the plain message", async () => {
    await expect(parseSheet(new File(["x"], "notes.txt"))).rejects.toThrow(UNREADABLE);
    await expect(parseSheet(new File([new Uint8Array([1, 2, 3, 4])], "broken.xlsx"))).rejects.toBeInstanceOf(SheetError);
  });

  it("should refuse an empty sheet, an oversize file and more than 5,000 rows", async () => {
    await expect(parseSheet(file([["Part name", "Qty"]]))).rejects.toThrow(/any parts/);
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.xlsx");
    await expect(parseSheet(big)).rejects.toThrow(/10 MB/);
    const many = [["Part name", "Qty"], ...Array.from({ length: 5001 }, (_, i) => [`P${i}`, 1])];
    await expect(parseSheet(file(many))).rejects.toThrow(/5,000/);
  });

  it("should report no header when nothing looks like a name, and still read the sheet from row 1", async () => {
    expect(findHeader([["a", "b"], ["c", "d"]])).toBe(-1);
    const sheet = await parseSheet(file([["Thing", "Count"], ["Seal", 4]]));
    expect(sheet.headers).toEqual(["Thing", "Count"]);
    expect(sheet.rows).toEqual([{ row: 2, cells: ["Seal", 4] }]);
  });
});

describe("import helpers", () => {
  it("should drop rows that have problems and count what the button will touch", () => {
    const rows: SheetRow[] = [{ row: 2, cells: [] }, { row: 3, cells: [] }, { row: 4, cells: [] }];
    const problems = [{ row: 3, field: "name" as const, message: "m", fix: "f" }];
    expect(withoutProblems(rows, problems).map((r) => r.row)).toEqual([2, 4]);
    expect(importCount({ ready: 10, existing: 4, problems }, "update")).toBe(14);
    expect(importCount({ ready: 10, existing: 4, problems }, "skip")).toBe(10);
  });

  it("should send rows in chunks, each with its own key, and report progress", async () => {
    const keys: string[] = [];
    const sizes: number[] = [];
    server.use(
      http.post("/api/parts/import", async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key") ?? "");
        const body = (await request.json()) as { rows: unknown[]; onExisting: string };
        sizes.push(body.rows.length);
        return HttpResponse.json({ success: true, data: { added: body.rows.length, updated: 0, skipped: 0, newPartIds: ["SP-1"] }, error: null, meta: null });
      }),
    );
    const rows = Array.from({ length: CHUNK * 2 + 1 }, (_, i) => ({ row: i + 2, cells: [`P${i}`, 1] }));
    const progress: number[] = [];
    const mapping = { ...autoMatch(["Part name", "Qty"]) };
    const totals = await runImport(rows, mapping, "update", (done) => progress.push(done));
    expect(sizes).toEqual([CHUNK, CHUNK, 1]);
    expect(new Set(keys).size).toBe(3);
    expect(keys.every((k) => /^[A-Za-z0-9_-]{8,100}$/.test(k))).toBe(true);
    expect(progress).toEqual([0, CHUNK, CHUNK * 2, CHUNK * 2 + 1]);
    expect(totals).toMatchObject({ added: CHUNK * 2 + 1, newPartIds: ["SP-1", "SP-1", "SP-1"] });
  });
});

describe("template", () => {
  it("should have a Part size column with a Small and a Big example", async () => {
    const book = await templateBook();
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(book.Sheets.Parts as XLSX.WorkSheet, { raw: false });
    expect(rows.map((r) => r["Part size"])).toEqual(["Small", "Big"]);
    expect(rows[0]).toHaveProperty("Vendors");
    expect(rows[1]?.Vendors).toBe("Porwal Tech Corp");
  });
});

describe("template departments", () => {
  it("should have a Department column with examples, and list the six departments on the help sheet", async () => {
    const book = await templateBook();
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(book.Sheets.Parts as XLSX.WorkSheet, { raw: false });
    expect(rows.map((r) => r.Department)).toEqual(["Loom", "Printing"]);
    const help = XLSX.utils.sheet_to_json<string[]>(book.Sheets["What each column needs"] as XLSX.WorkSheet, { header: 1 });
    expect(help.find((r) => String(r[0]).endsWith("Department"))?.[1]).toBe("Optional: one of Loom, Plant, Finishing, Quality, Electric, Printing");
  });
});
