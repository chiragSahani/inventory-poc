import type { Response } from "express";

import type { Meta } from "../types/http.types.js";

export function sendOk<T>(
  res: Response,
  data: T,
  meta: Meta | null = null,
  status = 200,
): void {
  res.status(status).json({ success: true, data, error: null, meta });
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  res
    .status(status)
    .json({ success: false, data: null, error: { code, message }, meta: null });
}
