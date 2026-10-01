// Displacement map for the sheet's rim: neutral grey inside, the backdrop bends in the outer `bezel` px.
// k < 1 renders at lower resolution; the SVG filter stretches it. Returns null where canvas is unavailable.
export function makeRefractionMap(
  w: number,
  h: number,
  radius: number,
  bezel: number,
  k: number,
): string | null {
  const W = Math.round(w * k);
  const H = Math.round(h * k);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const hw = w / 2;
  const hh = h / 2;
  // Signed distance to the rounded rectangle: negative inside.
  const sd = (x: number, y: number): number => {
    const qx = Math.abs(x - hw) - (hw - radius);
    const qy = Math.abs(y - hh) - (hh - radius);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5) / k;
      const y = (j + 0.5) / k;
      const depth = -sd(x, y);
      let r = 128;
      let g = 128;
      if (depth >= 0 && depth < bezel) {
        const e = 0.5;
        const gx = sd(x + e, y) - sd(x - e, y);
        const gy = sd(x, y + e) - sd(x, y - e);
        const len = Math.hypot(gx, gy) || 1;
        const strength = Math.pow(1 - depth / bezel, 2.2); // strongest at the very edge
        r = 128 + 127 * (-gx / len) * strength;
        g = 128 + 127 * (-gy / len) * strength;
      }
      const p = (j * W + i) * 4;
      d[p] = r;
      d[p + 1] = g;
      d[p + 2] = 128;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}
