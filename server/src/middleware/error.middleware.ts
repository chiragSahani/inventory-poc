import type { NextFunction, Request, Response } from "express";

import { logger } from "../lib/logger.js";
import { AppError } from "../util/app-error.js";
import { sendError } from "../util/response.util.js";

export function notFoundHandler(_req: Request, res: Response): void {
  sendError(res, 404, "NOT_FOUND", "Part not found.");
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    sendError(res, err.status, err.code, err.message, err.details);
    return;
  }
  const maybeStatus =
    (err as { status?: number; statusCode?: number } | undefined) ?? {};
  const status = maybeStatus.status ?? maybeStatus.statusCode;
  if (status === 413) {
    sendError(
      res,
      413,
      "PAYLOAD_TOO_LARGE",
      "This is too much to send at once.",
    );
    return;
  }
  if (status !== undefined && status >= 400 && status < 500) {
    sendError(res, 400, "BAD_REQUEST", "The request could not be read.");
    return;
  }
  logger.error({ err }, "unhandled error");
  sendError(
    res,
    500,
    "INTERNAL_ERROR",
    "Something went wrong. Please try again.",
  );
}
