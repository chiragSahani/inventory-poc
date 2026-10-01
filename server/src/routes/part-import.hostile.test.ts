import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildCsv, buildXlsx } from "../test/sheet-fixtures.js";
import { bearer } from "../test/route-helpers.js";

const PREVIEW = "/api/parts/import?mode=preview";
const COMMIT = "/api/parts/import?mode=commit";

async function send(
  url: string,
  file: Buffer | null,
  filename: string,
  fields: Record<string, string> = {},
): Promise<request.Response> {
  const req = request(app)
    .post(url)
    .set("Authorization", await bearer("admin"));
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  if (file) req.attach("file", file, filename);
  return req;
}

const counts = async (): Promise<number[]> => [
  await Part.countDocuments(),
  await StockMove.countDocuments(),
  await Counter.countDocuments(),
];

function expectEnvelopeError(res: request.Response, status: number): void {
  expect(res.status).toBe(status);
  expect(res.body.success).toBe(false);
  const text = JSON.stringify(res.body);
  expect(text).not.toMatch(
    /SKU|stack|\bat .*\.ts|MongoServerError|node_modules/i,
  );
}

describe("hostile files", () => {
  it("should return 413 envelope for 5 MB + 1 even on an xlsx name", async () => {
    const res = await send(
      PREVIEW,
      Buffer.alloc(5 * 1024 * 1024 + 1, 0x50),
      "x.xlsx",
    );
    expectEnvelopeError(res, 413);
    expect(res.body.error.code).toBe("FILE_TOO_LARGE");
  });

  it("should reject an exe renamed to xlsx and csv", async () => {
    const exe = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200, 0)]);
    for (const name of ["a.xlsx", "a.csv", "a.xls", "a.exe"]) {
      const res = await send(PREVIEW, exe, name);
      expectEnvelopeError(res, 400);
      expect(res.body.error.code).toBe("UNSUPPORTED_FILE");
    }
  });

  it("should reject a csv with a different content type than its bytes", async () => {
    const xlsx = buildXlsx([["Name"], ["a"]]);
    const res = await send(PREVIEW, xlsx, "a.csv");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNSUPPORTED_FILE");
  });

  it("should return FILE_UNREADABLE for a zip with evil.txt", async () => {
    const evil = makeZip("evil.txt", "hello");
    const res = await send(PREVIEW, evil, "evil.xlsx");
    expectEnvelopeError(res, 400);
    expect(res.body.error.code).toBe("FILE_UNREADABLE");
  });

  it("should reject invalid UTF-8 csv, empty file", async () => {
    const bad = Buffer.from([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0xff, 0xfe, 0xc3]);
    const r1 = await send(PREVIEW, bad, "a.csv");
    expectEnvelopeError(r1, 400);
    expect(r1.body.error.code).toBe("UNSUPPORTED_FILE");
    const r2 = await send(PREVIEW, Buffer.alloc(0), "a.csv");
    expectEnvelopeError(r2, 400);
  });

  it("should not pollute Object.prototype with __proto__ / constructor headers", async () => {
    const aoa = [
      ["Name", "__proto__", "constructor", "prototype", "toString", "polluted"],
      ["Seal", "x", "y", "z", "w", "p"],
    ];
    for (const buf of [buildXlsx(aoa), buildCsv(aoa)]) {
      const kind = buf[0] === 0x50 ? "a.xlsx" : "a.csv";
      const res = await send(PREVIEW, buf, kind);
      expect(res.status).toBe(200);
      const res2 = await send(COMMIT, buf, kind, {
        mapping: JSON.stringify({ headerRow: 1, fields: { name: 0 } }),
      });
      expect(res2.status).toBe(200);
    }
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
    expect(
      Object.prototype.hasOwnProperty.call(Object.prototype, "polluted"),
    ).toBe(false);
  });

  it("should accept exactly 5000 rows and reject 5001", async () => {
    const rows = (n: number): unknown[][] => [
      ["Name", "Qty"],
      ...Array.from({ length: n }, (_, i) => [`Item ${i}`, 1]),
    ];
    const ok = await send(PREVIEW, buildXlsx(rows(5000)), "a.xlsx");
    expect(ok.status).toBe(200);
    expect(ok.body.data.counts.add).toBe(5000);
    const bad = await send(PREVIEW, buildXlsx(rows(5001)), "a.xlsx");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("TOO_MANY_ROWS");
    const bigCsv = await send(PREVIEW, buildCsv(rows(5001)), "a.csv");
    expect(bigCsv.body.error.code).toBe("TOO_MANY_ROWS");
    expect((await send(PREVIEW, buildCsv(rows(5000)), "a.csv")).status).toBe(
      200,
    );
  });

  it("should accept 5000 rows with the header on row 10", async () => {
    const aoa: unknown[][] = Array.from({ length: 9 }, () => []);
    aoa.push(["Name"]);
    for (let i = 0; i < 5000; i++) aoa.push([`Item ${i}`]);
    const res = await send(PREVIEW, buildXlsx(aoa), "a.xlsx");
    expect(res.status).toBe(200);
    expect(res.body.data.counts.add).toBe(5000);
  });

  it("should cap long cell text as a row error and read 60+ columns", async () => {
    const long = "x".repeat(30000);
    const wide = ["Name", ...Array.from({ length: 70 }, (_, i) => `c${i}`)];
    const res = await send(
      PREVIEW,
      buildXlsx([wide, [long, ...Array(70).fill("v")], ["Ok"]]),
      "a.xlsx",
    );
    expect(res.status).toBe(200);
    expect(res.body.data.rows[0].action).toBe("error");
    expect(res.body.data.rows[1].action).toBe("add");
    expect(res.body.data.columns.length).toBe(50);
    expect(res.body.data.sheetWarnings.length).toBe(1);
  });

  it("should read a formula-only cell as its saved value and never evaluate", async () => {
    const buf = buildXlsx(
      [["Name", "Qty"], ["Seal"]],
      [{ r: 1, c: 1, v: 7, f: "1+1" }],
    );
    const res = await send(PREVIEW, buf, "a.xlsx");
    expect(res.status).toBe(200);
    expect(res.body.data.rows[0].data.qty).toBe(7);
  });

  it("should handle a header-only sheet", async () => {
    const res = await send(PREVIEW, buildXlsx([["Name", "Qty"]]), "a.xlsx");
    expect(res.status).toBe(200);
    expect(res.body.data.rows).toEqual([]);
    expect(res.body.data.counts.rows).toBe(0);
  });

  it("should handle duplicated headers: left wins, right noted", async () => {
    const res = await send(
      PREVIEW,
      buildXlsx([
        ["Name", "Qty", "Qty", "Name"],
        ["Seal", 1, 2, "Other"],
      ]),
      "a.xlsx",
    );
    expect(res.status).toBe(200);
    const cols = res.body.data.columns;
    expect(cols[0].field).toBe("name");
    expect(cols[3].field).toBeNull();
    expect(cols[3].note).toBeTruthy();
    expect(res.body.data.rows[0].data.qty).toBe(1);
  });

  it("should not parse the body of an unauthenticated or forbidden request", async () => {
    const res = await request(app)
      .post(PREVIEW)
      .attach("file", Buffer.alloc(64 * 1024, 1), "a.xlsx");
    expect([401]).toContain(res.status);
    const store = await request(app)
      .post(PREVIEW)
      .set("Authorization", await bearer("store"))
      .attach("file", Buffer.alloc(64 * 1024, 1), "a.xlsx");
    expect(store.status).toBe(403);
  });
});

describe("hostile mapping field", () => {
  const file = buildXlsx([
    ["Name", "Qty"],
    ["Seal", 1],
  ]);

  it.each([
    [
      "huge JSON",
      JSON.stringify({
        headerRow: 1,
        fields: { name: 0 },
        pad: "x".repeat(300000),
      }),
      400,
    ],
    [
      "extra keys",
      JSON.stringify({ headerRow: 1, fields: { name: 0 }, extra: 1 }),
      400,
    ],
    [
      "extra field key",
      JSON.stringify({ headerRow: 1, fields: { name: 0, bogus: 1 } }),
      400,
    ],
    [
      "__proto__ in fields",
      '{"headerRow":1,"fields":{"name":0,"__proto__":{"qty":1}}}',
      400,
    ],
    [
      "__proto__ top",
      '{"__proto__":{"x":1},"headerRow":1,"fields":{"name":0}}',
      400,
    ],
    [
      "constructor key",
      '{"headerRow":1,"fields":{"name":0,"constructor":1}}',
      400,
    ],
    ["array", "[]", 400],
    ["null", "null", 400],
    ["fraction index", '{"headerRow":1,"fields":{"name":0.5}}', 400],
    ["headerRow past data", '{"headerRow":9,"fields":{"name":0}}', 400],
    ["deep nesting", "[".repeat(5000), 400],
  ])("should return 400 for %s", async (_label, mapping, status) => {
    const before = await counts();
    const res = await send(COMMIT, file, "a.xlsx", { mapping });
    expectEnvelopeError(res, status);
    expect(await counts()).toEqual(before);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it("should reject a duplicate mapping field submitted twice", async () => {
    const req = request(app)
      .post(COMMIT)
      .set("Authorization", await bearer("admin"))
      .field("mapping", '{"headerRow":1,"fields":{"name":0}}')
      .field("mapping", '{"headerRow":1,"fields":{"name":0,"qty":1}}')
      .attach("file", file, "a.xlsx");
    const res = await req;
    expect(res.status).toBe(400);
  });

  it("should reject unknown extra form fields", async () => {
    const res = await send(PREVIEW, file, "a.xlsx", { evil: "1" });
    expect(res.status).toBe(400);
  });
});

function makeZip(name: string, content: string): Buffer {
  const nameB = Buffer.from(name);
  const data = Buffer.from(content);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameB.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameB.length, 28);
  const localPart = Buffer.concat([local, nameB, data]);
  const centralPart = Buffer.concat([central, nameB]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralPart.length, 12);
  end.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralPart, end]);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

describe("price stays out of part creation", () => {
  it("should still reject price on POST /api/parts", async () => {
    const token = await bearer("admin");
    const post = await request(app)
      .post("/api/parts")
      .set("Authorization", token)
      .send({ sku: "P-9", name: "X", price: 5 });
    expect(post.status).toBe(400);
  });
});
