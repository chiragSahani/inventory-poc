import { inflateSync } from "node:zlib";

import type { Response } from "superagent";

export function binary(
  res: Response,
  cb: (err: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  res.on("data", (d: Buffer) => chunks.push(d));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}

export function pageCount(buf: Buffer): number {
  return buf.toString("latin1").match(/\/Type \/Page(?!s)/g)?.length ?? 0;
}

export function hasImages(buf: Buffer): boolean {
  const raw = buf.toString("latin1");
  return raw.includes("/Subtype /Image") || raw.includes("/XObject");
}

export function contentStreams(buf: Buffer): string[] {
  const raw = buf.toString("latin1");
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = raw.indexOf("stream\n", from);
    if (start < 0) return out;
    const end = raw.indexOf("\nendstream", start);
    const body = Buffer.from(raw.slice(start + 7, end), "latin1");
    try {
      out.push(inflateSync(body).toString("latin1"));
    } catch {
      out.push("");
    }
    from = end + 10;
  }
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rects(stream: string): Rect[] {
  const re = /(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re/g;
  return [...stream.matchAll(re)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    w: Number(m[3]),
    h: Number(m[4]),
  }));
}
