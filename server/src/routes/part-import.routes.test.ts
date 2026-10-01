import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildCsv, buildXls, buildXlsx } from "../test/sheet-fixtures.js";
import { bearer, expectClean, roleMatrix } from "./../test/route-helpers.js";

const URL_PREVIEW = "/api/parts/import?mode=preview";
const URL_COMMIT = "/api/parts/import?mode=commit";
const MAPPING = { headerRow: 3, fields: { name: 1, partNo: 2, qty: 3 } };
const ROWS = [
  ["Store list"],
  [],
  ["Sr", "Parts Name", "Part No", "Qty"],
  [1, "Seal", "S-1", 5],
  [2, "Pin", null, 2],
];

async function send(
  url: string,
  file: Buffer | null,
  filename: string,
  fields: Record<string, string> = {},
  role: "admin" | "manager" = "admin",
): Promise<request.Response> {
  const req = request(app)
    .post(url)
    .set("Authorization", await bearer(role));
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  if (file) req.attach("file", file, filename);
  return req;
}

describe("POST /api/parts/import access", () => {
  roleMatrix([["post", URL_PREVIEW, ["admin", "manager"]]]);

  it("should allow admin and manager", async () => {
    const buf = buildXlsx(ROWS);
    expect((await send(URL_PREVIEW, buf, "a.xlsx")).status).toBe(200);
    expect((await send(URL_PREVIEW, buf, "a.xlsx", {}, "manager")).status).toBe(
      200,
    );
  });
});

describe("POST /api/parts/import upload checks", () => {
  it("should return 413 over 5 MB", async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 0x61);
    const res = await send(URL_PREVIEW, big, "big.csv");
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("FILE_TOO_LARGE");
  });

  it("should return 400 for a missing file or a JSON body", async () => {
    const none = await send(URL_PREVIEW, null, "");
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe("VALIDATION_ERROR");
    const json = await request(app)
      .post(URL_PREVIEW)
      .set("Authorization", await bearer("admin"))
      .send({ a: 1 });
    expect(json.status).toBe(400);
  });

  it.each([
    ["wrong extension", Buffer.from("a,b\n1,2"), "a.txt"],
    ["xlsx named csv", buildXlsx(ROWS), "a.csv"],
    ["csv named xlsx", Buffer.from("a,b\n1,2"), "a.xlsx"],
    ["empty file", Buffer.alloc(0), "a.csv"],
  ])("should return UNSUPPORTED_FILE for %s", async (_n, buf, name) => {
    const res = await send(URL_PREVIEW, buf, name);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNSUPPORTED_FILE");
  });

  it("should return FILE_UNREADABLE for a zip that is not xlsx", async () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]);
    const res = await send(URL_PREVIEW, zip, "a.xlsx");
    expect(res.body.error.code).toBe("FILE_UNREADABLE");
  });

  it("should return TOO_MANY_ROWS for 5001 rows", async () => {
    const rows = [
      ["Name"],
      ...Array.from({ length: 5001 }, (_, i) => [`P${i}`]),
    ];
    const res = await send(URL_PREVIEW, buildCsv(rows), "a.csv");
    expect(res.body.error.code).toBe("TOO_MANY_ROWS");
  });
});

describe("POST /api/parts/import validation", () => {
  const buf = buildXlsx(ROWS);

  it.each([
    ["bad mode", "/api/parts/import?mode=x", {}],
    ["no mode", "/api/parts/import", {}],
    ["commit without mapping", URL_COMMIT, {}],
    ["bad JSON", URL_PREVIEW, { mapping: "{nope" }],
    [
      "mapping without name",
      URL_PREVIEW,
      { mapping: JSON.stringify({ headerRow: 3, fields: { qty: 3 } }) },
    ],
    [
      "duplicate indexes",
      URL_PREVIEW,
      {
        mapping: JSON.stringify({ headerRow: 3, fields: { name: 1, qty: 1 } }),
      },
    ],
    [
      "out-of-range index",
      URL_PREVIEW,
      {
        mapping: JSON.stringify({ headerRow: 3, fields: { name: 1, qty: 40 } }),
      },
    ],
    [
      "header row 11",
      URL_PREVIEW,
      { mapping: JSON.stringify({ headerRow: 11, fields: { name: 1 } }) },
    ],
  ])("should return 400 for %s", async (_n, url, fields) => {
    const res = await send(url, buf, "a.xlsx", fields);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should name the missing column for an out-of-range index", async () => {
    const res = await send(URL_PREVIEW, buf, "a.xlsx", {
      mapping: JSON.stringify({ headerRow: 3, fields: { name: 1, qty: 40 } }),
    });
    expect(res.body.error.message).toBe("Column AO is not in the file.");
  });
});

describe("POST /api/parts/import happy paths", () => {
  it("should preview with the header on row 3", async () => {
    const res = await send(URL_PREVIEW, buildXlsx(ROWS), "a.xlsx");
    expect(res.status).toBe(200);
    expect(res.body.data.headerRow).toBe(3);
    expect(
      res.body.data.columns.map((c: { field: string }) => c.field),
    ).toEqual([null, "name", "partNo", "qty"]);
    expect(res.body.data.counts).toMatchObject({ rows: 2, add: 2 });
    expect(res.body.data.rows[0].row).toBe(4);
    expectClean(res.body);
    expect(await Part.countDocuments()).toBe(0);
  });

  it.each([
    ["xlsx", buildXlsx(ROWS), "a.xlsx"],
    ["xls", buildXls(ROWS), "a.xls"],
    ["csv", buildCsv(ROWS), "a.csv"],
  ])("should commit a %s file", async (_n, buf, name) => {
    await Part.deleteMany({});
    const res = await send(URL_COMMIT, buf, name, {
      mapping: JSON.stringify(MAPPING),
    });
    expect(res.status).toBe(200);
    expect(res.body.data.message).toBe(
      "Added 2 parts and updated 0. 0 rows skipped.",
    );
    expect(await Part.countDocuments()).toBe(2);
    expect(await StockMove.countDocuments()).toBe(2);
    expectClean(res.body);
  });

  it("should return IMPORT_HAS_ERRORS when a row is bad", async () => {
    const buf = buildXlsx([
      ["Name", "Qty"],
      ["Seal", "abc"],
    ]);
    const res = await send(URL_COMMIT, buf, "a.xlsx", {
      mapping: JSON.stringify({ headerRow: 1, fields: { name: 0, qty: 1 } }),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("IMPORT_HAS_ERRORS");
  });
});
