import jsQRModule from "jsqr";
import { PNG } from "pngjs";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { Part } from "../models/Part.js";
import { binary } from "../test/pdf-helpers.js";
import { bearer, call, roleMatrix } from "../test/route-helpers.js";

const jsQR = (
  typeof jsQRModule === "function"
    ? jsQRModule
    : (jsQRModule as { default: typeof jsQRModule.default }).default
) as typeof jsQRModule.default;

function decode(buf: Buffer): string | undefined {
  const src = PNG.sync.read(buf);
  const pad = 40;
  const out = new PNG({
    width: src.width + pad * 2,
    height: src.height + pad * 2,
  });
  out.data.fill(255);
  PNG.bitblt(src, out, 0, 0, src.width, src.height, pad, pad);
  const code = jsQR(new Uint8ClampedArray(out.data), out.width, out.height);
  return code?.data;
}

describe("part QR routes", () => {
  roleMatrix([
    ["get", "/api/parts/P-1/qr.svg", ["admin", "manager", "store", "mechanic"]],
    ["get", "/api/parts/P-1/qr.png", ["admin", "manager", "store", "mechanic"]],
  ]);

  it("should return an SVG sized for the matrix with a quiet zone", async () => {
    await Part.create({ _id: "SP-0001", name: "B" });
    const res = await call(
      "get",
      "/api/parts/SP-0001/qr.svg",
      await bearer("mechanic"),
    )
      .buffer(true)
      .parse(binary);
    const text = (res.body as Buffer).toString("utf8");
    const n =
      QRCode.create("SP-0001", { errorCorrectionLevel: "M" }).modules.size + 4;
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/svg+xml; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("private, max-age=86400");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-disposition"]).toBeUndefined();
    expect(text.startsWith("<svg")).toBe(true);
    expect(text).toContain(`viewBox="0 0 ${n} ${n}"`);
  });

  it.each(["SP-0001", "a b", "a/b"])(
    "should return a PNG that decodes to %s",
    async (sku) => {
      await Part.create({ _id: sku, name: "B" });
      const res = await call(
        "get",
        `/api/parts/${encodeURIComponent(sku)}/qr.png`,
        await bearer("store"),
      )
        .buffer(true)
        .parse(binary);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("image/png");
      const png = PNG.sync.read(res.body as Buffer);
      expect([png.width, png.height]).toEqual([512, 512]);
      expect(decode(res.body as Buffer)).toBe(sku);
    },
  );

  it("should return 404 for an unknown part", async () => {
    const token = await bearer("admin");
    expect((await call("get", "/api/parts/NOPE/qr.svg", token)).status).toBe(
      404,
    );
    expect((await call("get", "/api/parts/NOPE/qr.png", token)).status).toBe(
      404,
    );
  });
});
