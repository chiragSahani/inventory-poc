import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import {
  binary,
  contentStreams,
  hasImages,
  pageCount,
  rects,
} from "../test/pdf-helpers.js";
import { bearer, call, roleMatrix } from "../test/route-helpers.js";

async function seed(n: number, printed = 0): Promise<string[]> {
  const old = new Date("2020-01-01T00:00:00Z");
  const docs = Array.from({ length: n }, (_, i) => ({
    _id: `SP-${String(i + 1).padStart(4, "0")}`,
    name: `Part ${i + 1}`,
    ...(i < printed ? { printed_at: old } : {}),
  }));
  await Part.insertMany(docs);
  return docs.map((d) => d._id);
}

function print(body: unknown, role: "admin" | "store" = "admin") {
  return bearer(role).then((t) =>
    call("post", "/api/labels", t, body).buffer(true).parse(binary),
  );
}

const pdf = (res: { body: unknown }): Buffer => res.body as Buffer;

describe("POST /api/labels", () => {
  roleMatrix([["post", "/api/labels", ["admin", "manager", "store"]]]);

  it("should print one thermal page per label with the right headers", async () => {
    const skus = await seed(3);
    const res = await print({ skus, size: "thermal" });
    expect(res.status).toBe(200);
    expect(pageCount(pdf(res))).toBe(3);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toBe(
      'inline; filename="labels-thermal.pdf"',
    );
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(hasImages(pdf(res))).toBe(false);
  });

  it.each([
    [1, 1],
    [24, 1],
    [25, 2],
  ])("should put %i A4 labels on %i pages", async (n, pages) => {
    const res = await print({ skus: await seed(n), size: "a4" });
    expect(pageCount(pdf(res))).toBe(pages);
  });

  it("should draw exactly one QR on the second A4 page", async () => {
    const skus = await seed(25);
    const res = await print({ skus, size: "a4" });
    const streams = contentStreams(pdf(res)).filter((s) => rects(s).length > 0);
    expect(streams).toHaveLength(2);
    const second = rects(streams[1]);
    const xs = second.map((r) => r.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(80);
  });

  it("should print only unprinted parts and stamp them", async () => {
    await seed(3, 1);
    const res = await print({ filter: "unprinted", size: "thermal" });
    expect(pageCount(pdf(res))).toBe(2);
    const docs = await Part.find().sort({ _id: 1 });
    expect(docs[0].printed_at?.toISOString()).toBe("2020-01-01T00:00:00.000Z");
    expect(docs[1].printed_at).toBeInstanceOf(Date);
    expect(docs[2].printed_at).toBeInstanceOf(Date);
    const again = await print({ filter: "unprinted", size: "thermal" });
    expect(again.status).toBe(404);
  });

  it("should not stamp when markPrinted is false and should restamp on all", async () => {
    await seed(2);
    await print({ filter: "all", size: "thermal", markPrinted: false });
    expect(await Part.countDocuments({ printed_at: { $ne: null } })).toBe(0);
    await print({ filter: "all", size: "thermal" });
    expect(await Part.countDocuments({ printed_at: { $ne: null } })).toBe(2);
  });

  it("should reject unknown codes with the missing list", async () => {
    await seed(1);
    const res = await call("post", "/api/labels", await bearer("admin"), {
      skus: ["SP-0001", "NOPE", "ALSO"],
      size: "thermal",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNKNOWN_PARTS");
    expect(res.body.error.missing).toEqual(["NOPE", "ALSO"]);
  });

  it.each([
    [{ size: "thermal" }],
    [{ skus: ["A"], filter: "all", size: "thermal" }],
    [{ skus: [], size: "thermal" }],
    [{ skus: Array.from({ length: 501 }, (_, i) => `C${i}`), size: "thermal" }],
    [{ skus: [""], size: "thermal" }],
    [{ skus: ["A"], size: "huge" }],
  ])("should return 400 for %j", async (body) => {
    const res = await call("post", "/api/labels", await bearer("admin"), body);
    expect(res.status).toBe(400);
  });

  it("should dedupe repeated codes", async () => {
    await seed(3);
    const res = await print({
      skus: ["SP-0001", "SP-0001", "SP-0002", "SP-0003"],
      size: "thermal",
    });
    expect(pageCount(pdf(res))).toBe(3);
  });

  it("should print 500 and refuse 501 on all", async () => {
    await seed(500);
    const ok = await print({
      filter: "all",
      size: "thermal",
      markPrinted: false,
    });
    expect(pageCount(pdf(ok))).toBe(500);
    await Part.create({ _id: "SP-9999", name: "Extra" });
    const bad = await call("post", "/api/labels", await bearer("admin"), {
      filter: "all",
      size: "thermal",
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("TOO_MANY_LABELS");
    const first = await print({ filter: "unprinted", size: "thermal" });
    expect(pageCount(pdf(first))).toBe(500);
  });

  it("should refuse a long legacy code that cannot fit", async () => {
    await Part.create({ _id: "L".repeat(64), name: "Legacy" });
    const res = await call("post", "/api/labels", await bearer("admin"), {
      skus: ["L".repeat(64)],
      size: "thermal",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("LABEL_CODE_TOO_LONG");
    expect(res.body.error.skus).toEqual(["L".repeat(64)]);
  });

  it("should return 404 NO_LABELS when there are no parts", async () => {
    const res = await call("post", "/api/labels", await bearer("admin"), {
      filter: "all",
      size: "a4",
    });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NO_LABELS");
  });
});

describe("GET /api/parts/:sku/label.pdf", () => {
  roleMatrix([
    ["get", "/api/parts/P-1/label.pdf", ["admin", "manager", "store"]],
  ]);

  it("should print and stamp, but not on preview", async () => {
    await seed(1);
    const token = await bearer("store");
    const preview = await call(
      "get",
      "/api/parts/SP-0001/label.pdf?preview=1",
      token,
    )
      .buffer(true)
      .parse(binary);
    expect(preview.status).toBe(200);
    expect(pageCount(pdf(preview))).toBe(1);
    expect((await Part.findById("SP-0001"))?.printed_at).toBeUndefined();
    const res = await call("get", "/api/parts/SP-0001/label.pdf?size=a4", token)
      .buffer(true)
      .parse(binary);
    expect(res.headers["content-disposition"]).toBe(
      'inline; filename="SP-0001-label.pdf"',
    );
    expect((await Part.findById("SP-0001"))?.printed_at).toBeInstanceOf(Date);
  });

  it("should return 404 for an unknown part and 400 for a bad size", async () => {
    const token = await bearer("admin");
    expect((await call("get", "/api/parts/NOPE/label.pdf", token)).status).toBe(
      404,
    );
    expect(
      (await call("get", "/api/parts/NOPE/label.pdf?size=xl", token)).status,
    ).toBe(400);
  });
});
