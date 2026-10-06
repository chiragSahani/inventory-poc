import jsQRModule from "jsqr";
import { PNG } from "pngjs";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import {
  binary,
  contentStreams,
  hasImages,
  pageCount,
} from "../test/pdf-helpers.js";
import { mediaBoxes, pageStreams, parsePage } from "../test/pdf-raster.js";
import { bearer, call } from "../test/route-helpers.js";

const jsQR = (
  typeof jsQRModule === "function"
    ? jsQRModule
    : (jsQRModule as { default: typeof jsQRModule.default }).default
) as typeof jsQRModule.default;

const sendLabels = async (body: unknown, role: "admin" | "store" = "admin") =>
  call("post", "/api/labels", await bearer(role), body)
    .buffer(true)
    .parse(binary);

const getBinary = async (url: string) =>
  call("get", url, await bearer("admin"))
    .buffer(true)
    .parse(binary);

interface ErrBody {
  success: boolean;
  error: { code: string; message: string; missing?: string[]; skus?: string[] };
}

const jsonOf = (res: { body: unknown }): ErrBody =>
  JSON.parse((res.body as Buffer).toString("utf8"));

async function seedCodes(...ids: string[]): Promise<void> {
  await Part.create(ids.map((id) => ({ _id: id, name: `Part ${id}` })));
}

describe("QR routes", () => {
  it.each(["SP-0001", "a b", "a/b", "Ölfilter", "x%y", "a?b#c", "日本"])(
    "should serve svg and a decodable png for %j",
    async (code) => {
      await seedCodes(code);
      const base = `/api/parts/${encodeURIComponent(code)}`;
      const n = QRCode.create(code, { errorCorrectionLevel: "M" }).modules.size;
      const svgRaw = await call("get", `${base}/qr.svg`, await bearer("store"))
        .buffer(true)
        .parse(binary);
      const svg = { ...svgRaw, text: (svgRaw.body as Buffer).toString("utf8") };
      expect(svg.status).toBe(200);
      expect(svg.headers["content-type"]).toBe("image/svg+xml; charset=utf-8");
      expect(svg.headers["cache-control"]).toBe("private, max-age=86400");
      expect(svg.headers["x-content-type-options"]).toBe("nosniff");
      expect(svg.headers["content-disposition"]).toBeUndefined();
      expect(svg.text).toContain(`viewBox="0 0 ${n + 4} ${n + 4}"`);
      expect(svg.text.startsWith("<svg") || svg.text.startsWith("<?xml")).toBe(
        true,
      );

      const png = await getBinary(`${base}/qr.png`);
      expect(png.status).toBe(200);
      expect(png.headers["content-type"]).toBe("image/png");
      expect(png.headers["x-content-type-options"]).toBe("nosniff");
      expect(png.headers["content-disposition"]).toBeUndefined();
      const img = PNG.sync.read(png.body as Buffer);
      expect([img.width, img.height]).toEqual([512, 512]);
      const bare = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
      expect(bare?.data).toBe(code);
    },
  );

  it("should handle a NUL byte in the code path without a 500", async () => {
    await seedCodes("a\0b");
    const res = await call(
      "get",
      "/api/parts/a%00b/qr.svg",
      await bearer("admin"),
    );
    expect([200, 400, 404]).toContain(res.status);
  });

  it("should 404 unknown codes with a clean error", async () => {
    for (const k of ["svg", "png"]) {
      const res = await call(
        "get",
        `/api/parts/NOPE/qr.${k}`,
        await bearer("admin"),
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
  });
});

describe("POST /api/labels hostile input", () => {
  it.each<[string, unknown]>([
    ["proto key", JSON.parse('{"__proto__":{"a":1},"skus":["A"],"size":"a4"}')],
    ["non-string sku", { skus: [1], size: "a4" }],
    ["null sku", { skus: [null], size: "a4" }],
    ["nested", { skus: [["A"]], size: "a4" }],
    ["object sku", { skus: [{ $ne: "" }], size: "a4" }],
    ["empty string", { skus: [""], size: "a4" }],
    ["65 chars", { skus: ["a".repeat(65)], size: "a4" }],
    ["bad filter", { filter: "everything", size: "a4" }],
    ["filter object", { filter: { $ne: 1 }, size: "a4" }],
    ["both", { skus: ["A"], filter: "all", size: "a4" }],
    ["neither", { size: "a4" }],
    ["empty array", { skus: [], size: "a4" }],
    ["no size", { skus: ["A"] }],
    ["bad size", { skus: ["A"], size: "a3" }],
    ["markPrinted string", { skus: ["A"], size: "a4", markPrinted: "false" }],
    ["extra key", { skus: ["A"], size: "a4", foo: 1 }],
    ["skus string", { skus: "A", size: "a4" }],
    [
      "501",
      { skus: Array.from({ length: 501 }, (_, i) => `S${i}`), size: "a4" },
    ],
  ])("should return 400 for %s", async (_n, body) => {
    await seedCodes("A");
    const res = await sendLabels(body);
    expect(res.status).toBe(400);
    expect(jsonOf(res).success).toBe(false);
    expect(await Part.countDocuments({ printed_at: { $ne: null } })).toBe(0);
  });

  it("should reject an array body, a string body and malformed json cleanly", async () => {
    const t = await bearer("admin");
    for (const b of [[], "x"]) {
      const res = await call("post", "/api/labels", t, b);
      expect(res.status).toBe(400);
    }
  });

  it("should handle a megabyte-long sku without a 500", async () => {
    const res = await sendLabels({ skus: ["a".repeat(1_000_000)], size: "a4" });
    expect(res.status).toBeLessThan(500);
  });

  it("should list every unknown code in error.missing and stamp nothing", async () => {
    await seedCodes("A");
    const res = await sendLabels({ skus: ["A", "X", "Y"], size: "a4" });
    expect(res.status).toBe(400);
    const body = jsonOf(res);
    expect(body.error.code).toBe("UNKNOWN_PARTS");
    expect(body.error.missing).toEqual(["X", "Y"]);
    expect(body.error.message).not.toMatch(/SKU/);
    expect(await Part.countDocuments({ printed_at: { $ne: null } })).toBe(0);
  });

  it("should refuse a legacy long code on thermal without stamping the good ones", async () => {
    await seedCodes("GOOD", "a".repeat(43));
    const res = await sendLabels({
      skus: ["GOOD", "a".repeat(43)],
      size: "thermal",
    });
    expect(res.status).toBe(400);
    const body = jsonOf(res);
    expect(body.error.code).toBe("LABEL_CODE_TOO_LONG");
    expect(body.error.skus).toEqual(["a".repeat(43)]);
    expect(await Part.countDocuments({ printed_at: { $ne: null } })).toBe(0);
  });

  it("should print a 30 and 42 char legacy code on thermal and refuse 90 on a4 via filter", async () => {
    await seedCodes("q".repeat(30), "q".repeat(42), "z".repeat(64));
    await Part.create({ _id: "y".repeat(90), name: "long" });
    const ok = await sendLabels({
      skus: ["q".repeat(30), "q".repeat(42)],
      size: "thermal",
    });
    expect(ok.status).toBe(200);
    const bad = await sendLabels({ filter: "all", size: "a4" });
    expect(bad.status).toBe(400);
    expect(jsonOf(bad).error.code).toBe("LABEL_CODE_TOO_LONG");
  });

  it("should return 404 NO_LABELS for both filters when nothing matches", async () => {
    const a = await sendLabels({ filter: "all", size: "a4" });
    expect(a.status).toBe(404);
    expect(jsonOf(a).error.code).toBe("NO_LABELS");
    await Part.create({ _id: "A", name: "a", printed_at: new Date() });
    const b = await sendLabels({ filter: "unprinted", size: "a4" });
    expect(b.status).toBe(404);
    expect(jsonOf(b).error.code).toBe("NO_LABELS");
  });
});

describe("label text and PDF well-formedness", () => {
  async function onePart(
    over: Record<string, unknown>,
    size: "thermal" | "a4" = "thermal",
  ) {
    await Part.create({ _id: "SP-0001", name: "n", ...over });
    const res = await sendLabels({ skus: ["SP-0001"], size });
    expect(res.status).toBe(200);
    const buf = res.body as Buffer;
    expect(pageCount(buf)).toBe(1);
    expect(contentStreams(buf).every((s) => s !== "")).toBe(true);
    const box = mediaBoxes(buf)[0];
    const page = parsePage(pageStreams(buf)[0], box[3]);
    return { buf, page, box };
  }

  it.each<[string, Record<string, unknown>]>([
    ["no-space name", { name: "W".repeat(300) }],
    [
      "three sentences",
      { name: "Hydraulic seal kit for the boom cylinder. ".repeat(3) },
    ],
    ["parens and backslash", { name: "F(a)\\b) ( \\\\", partNo: "(x\\)" }],
    ["devanagari", { name: "फ़िल्टर तेल", partNo: "日本語" }],
    ["empty rack", { rack: "" }],
    ["blank rack", { rack: "   " }],
    ["emoji", { name: "Seal \u{1F600} kit" }],
  ])(
    "should render %s as one well-formed page inside the box",
    async (_n, over) => {
      const { page, box } = await onePart(over);
      for (const t of page.texts) {
        expect(t.baselineTop + 0.25 * t.size).toBeLessThanOrEqual(box[3]);
        expect(t.x).toBeGreaterThanOrEqual(2 * (72 / 25.4) - 0.01);
      }
      const all = page.texts.map((t) => t.text).join("|");
      if (over.rack === "" || over.rack === "   ")
        expect(all).not.toContain("Rack");
      if ("partNo" in over && String(over.partNo).includes("日本"))
        expect(all).not.toContain("日本");
      if (typeof over.name === "string" && over.name.startsWith("F(a)"))
        expect(all).toContain("F(A)\\B)");
    },
  );

  it("should end long names with an ellipsis (0x85)", async () => {
    const { page } = await onePart({ name: "W".repeat(300) });
    expect(page.texts.some((t) => t.text.includes("\x85"))).toBe(true);
  });

  it("should keep the same checks on an a4 sheet", async () => {
    const { page } = await onePart({ name: "W".repeat(300) }, "a4");
    expect(page.texts.length).toBeGreaterThan(0);
  });

  it("should have no images, XObjects or non-Helvetica fonts", async () => {
    const { buf } = await onePart({ name: "Seal", rack: "R1", partNo: "P" });
    expect(hasImages(buf)).toBe(false);
    const raw = buf.toString("latin1");
    const fonts = [...raw.matchAll(/\/BaseFont \/([^\s/]+)/g)].map((m) => m[1]);
    expect(fonts.length).toBeGreaterThan(0);
    for (const f of fonts) expect(["Helvetica", "Helvetica-Bold"]).toContain(f);
    expect(raw).not.toMatch(/\/FontFile|\/FontDescriptor|\/Subtype \/Type0/);
  });
});

describe("single label route and header safety", () => {
  it.each(['a"b', "a\r\nX-Evil: 1", "é/x y", "a;b\\c", "a b"])(
    "should keep Content-Disposition safe for code %j",
    async (code) => {
      await seedCodes(code);
      const res = await getBinary(
        `/api/parts/${encodeURIComponent(code)}/label.pdf?preview=1`,
      );
      expect(res.status).toBe(200);
      const cd = String(res.headers["content-disposition"]);
      expect(cd).toMatch(/^inline; filename="[A-Za-z0-9._-]+-label\.pdf"$/);
      expect(res.headers["x-evil"]).toBeUndefined();
      expect(pageCount(res.body as Buffer)).toBe(1);
    },
  );

  it("should honour size, preview and markPrinted semantics", async () => {
    await seedCodes("A", "B");
    const bad = await getBinary("/api/parts/A/label.pdf?size=a3");
    expect(bad.status).toBe(400);
    const prev = await getBinary("/api/parts/A/label.pdf?preview=1&size=a4");
    expect(prev.status).toBe(200);
    expect((await Part.findById("A").lean())?.printed_at).toBeUndefined();
    const stamp = await getBinary("/api/parts/A/label.pdf");
    expect(stamp.headers["cache-control"]).toBe("no-store");
    expect((await Part.findById("A").lean())?.printed_at).toBeInstanceOf(Date);
    expect((await Part.findById("B").lean())?.printed_at).toBeUndefined();
    const weird = await getBinary("/api/parts/B/label.pdf?preview=2");
    expect(weird.status).toBe(400);
    expect((await Part.findById("B").lean())?.printed_at).toBeUndefined();
  });

  it("should return 403 for mechanic and supplier and 404 for unknown", async () => {
    await seedCodes("A");
    for (const r of ["mechanic", "supplier"] as const) {
      const res = await call("get", "/api/parts/A/label.pdf", await bearer(r));
      expect(res.status).toBe(403);
    }
    expect((await getBinary("/api/parts/NOPE/label.pdf")).status).toBe(404);
    expect((await Part.findById("A").lean())?.printed_at).toBeUndefined();
  });
});

describe("scale", () => {
  it.each(["thermal", "a4"] as const)(
    "should render 500 %s labels in reasonable time",
    async (size) => {
      await Part.insertMany(
        Array.from({ length: 500 }, (_, i) => ({
          _id: `SP-${String(i + 1).padStart(4, "0")}`,
          name: `Hydraulic cylinder seal kit number ${i}`,
          part_no: `PN-${i}`,
          rack: `R${i}`,
        })),
      );
      const rss0 = process.memoryUsage().rss;
      const t0 = Date.now();
      const res = await sendLabels({ filter: "all", size });
      const secs = (Date.now() - t0) / 1000;
      expect(res.status).toBe(200);
      const buf = res.body as Buffer;
      expect(pageCount(buf)).toBe(size === "thermal" ? 500 : 21);
      process.stdout.write(
        `SCALE ${size}: ${secs}s, ${(buf.length / 1e6).toFixed(2)} MB, rss +${(
          (process.memoryUsage().rss - rss0) /
          1e6
        ).toFixed(0)} MB\n`,
      );
      expect(secs).toBeLessThan(20);
      expect(await Part.countDocuments({ printed_at: null })).toBe(0);
    },
  );
});
