import type { Response } from "express";

import { maskFor } from "./money-mask.js";
import type { ErrorDetails, Meta } from "../types/http.types.js";

export function sendOk<T>(
  res: Response,
  data: T,
  meta: Meta | null = null,
  status = 200,
): void {
  res.status(status).json({ success: true, data: maskFor(res.req?.user?.role, data), error: null, meta });
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: ErrorDetails,
): void {
  res.locals.errorCode = code;
  if (details?.retryAfter !== undefined) {
    res.set("Retry-After", String(details.retryAfter));
  }
  res.status(status).json({
    success: false,
    data: null,
    error: { code, message, ...details },
    meta: null,
  });
}

export function sendBinary(
  res: Response,
  body: Buffer | string,
  type: string,
  headers: Record<string, string>,
): void {
  res
    .status(200)
    .set({ ...headers, "Content-Type": type })
    .send(body);
}
