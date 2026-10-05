import { fetchBlob, sendForm, sendJson } from "./http";

/** The square the person drags the photo in, in pixels. */
export const VIEW = 256;
/** What is uploaded: 512 by 512, so it stays sharp on a high-density screen. */
export const OUT = 512;
export const MAX_BYTES = 5 * 1024 * 1024;
export const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

export interface Crop {
  zoom: number;
  /** How far the photo has been moved from the middle, in view pixels. */
  x: number;
  y: number;
}

export const START: Crop = { zoom: MIN_ZOOM, x: 0, y: 0 };

/** The first problem with a chosen file, in plain words, or null when it can be used. */
export function checkFile(file: { type: string; size: number }): string | null {
  if (!ACCEPT.includes(file.type)) return "Use a JPG, PNG or WebP photo.";
  if (file.size > MAX_BYTES) return "Use a photo under 5 MB.";
  return null;
}

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));

/** At zoom 1 the photo just covers the square, whatever its shape. */
const scaleFor = (width: number, height: number, zoom: number, view: number): number => (view / Math.min(width, height)) * zoom;

/** Keeps the photo covering the square: it can be moved, never off the edge. */
export function clampCrop(width: number, height: number, crop: Crop, view: number = VIEW): Crop {
  const zoom = clamp(crop.zoom, MIN_ZOOM, MAX_ZOOM);
  const s = scaleFor(width, height, zoom, view);
  const maxX = Math.max(0, (width * s - view) / 2);
  const maxY = Math.max(0, (height * s - view) / 2);
  return { zoom, x: clamp(crop.x, -maxX, maxX), y: clamp(crop.y, -maxY, maxY) };
}

/** Where to draw the photo in a square of `view` pixels. */
export function placement(width: number, height: number, crop: Crop, view: number = VIEW): { dx: number; dy: number; dw: number; dh: number } {
  const c = clampCrop(width, height, crop, view);
  const s = scaleFor(width, height, c.zoom, view);
  const dw = width * s;
  const dh = height * s;
  return { dx: view / 2 - dw / 2 + c.x, dy: view / 2 - dh / 2 + c.y, dw, dh };
}

/** The cropped square as a 512 pixel WebP (JPEG where the browser can't write WebP). */
export function renderCrop(image: HTMLImageElement, crop: Crop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  // Work out the crop in the preview's pixels, then draw it twice as large.
  const scale = OUT / VIEW;
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("This browser can't prepare the photo."));
  const { dx, dy, dw, dh } = placement(image.naturalWidth, image.naturalHeight, crop, VIEW);
  ctx.drawImage(image, dx * scale, dy * scale, dw * scale, dh * scale);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        if (webp && webp.type === "image/webp") return resolve(webp);
        canvas.toBlob((jpeg) => (jpeg ? resolve(jpeg) : reject(new Error("Couldn't prepare the photo."))), "image/jpeg", 0.88);
      },
      "image/webp",
      0.85,
    );
  });
}

export function uploadAvatar(photo: Blob): Promise<{ saved: boolean }> {
  const form = new FormData();
  form.append("file", photo, photo.type === "image/webp" ? "avatar.webp" : "avatar.jpg");
  return sendForm("/api/me/avatar", form);
}

export const removeAvatar = async (): Promise<void> => {
  await sendJson("/api/me/avatar", "DELETE", undefined);
};

export const fetchAvatar = (): Promise<Blob> => fetchBlob("/api/me/avatar");
