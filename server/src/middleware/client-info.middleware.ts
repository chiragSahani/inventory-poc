import type { NextFunction, Request, Response } from "express";

import { setClientInfo } from "../lib/request-context.js";

const MAX_UA = 300;

export function captureClientInfo(req: Request, _res: Response, next: NextFunction): void {
  setClientInfo({ userAgent: (req.header("user-agent") ?? "").slice(0, MAX_UA), ip: req.ip ?? "" });
  next();
}
