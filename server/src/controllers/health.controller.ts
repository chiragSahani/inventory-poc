import type { NextFunction, Request, Response } from "express";

import { checkReady } from "../services/health.service.js";
import { sendError, sendOk } from "../util/response.util.js";

export function healthController(_req: Request, res: Response): void {
  sendOk(res, { status: "ok" });
}

export async function readyController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (await checkReady()) {
      sendOk(res, { status: "ready" });
      return;
    }
    sendError(res, 503, "NOT_READY", "Service not ready.");
  } catch (err) {
    next(err);
  }
}
