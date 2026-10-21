import { useEffect, useState } from "react";

/** Draws a QR code for `text` as SVG markup. */
export type DrawQr = (text: string) => string;

// The QR writer comes from @zxing/library, which the camera scanner already uses. It is fetched the first time a
// QR code is drawn and kept after that.
let loaded: DrawQr | null = null;

export async function loadQr(): Promise<DrawQr> {
  if (loaded) return loaded;
  const { BarcodeFormat, EncodeHintType, QRCodeWriter } = await import("@zxing/library");
  const writer = new QRCodeWriter();
  // No quiet zone (the label's paper margin is one) and medium error correction, as the labels always had.
  const hints = new Map<number, unknown>([
    [EncodeHintType.MARGIN, 0],
    [EncodeHintType.ERROR_CORRECTION, "M"],
  ]);
  loaded = (text) => {
    const m = writer.encode(text, BarcodeFormat.QR_CODE, 0, 0, hints);
    const size = m.getWidth();
    let d = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (m.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path d="${d}" fill="black"/></svg>`;
  };
  return loaded;
}

/** The QR writer once it has arrived, `null` until then. Already-loaded means the first render has it. */
export function useQr(): DrawQr | null {
  const [draw, setDraw] = useState<DrawQr | null>(() => loaded);
  useEffect(() => {
    if (draw) return;
    let stale = false;
    void loadQr().then((d) => {
      if (!stale) setDraw(() => d);
    });
    return () => {
      stale = true;
    };
  }, [draw]);
  return draw;
}
