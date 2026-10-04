import { randomUUID } from "node:crypto";

import type { NextFunction, Request, RequestHandler, Response } from "express";

import { config } from "../lib/env.js";
import { logger } from "../lib/logger.js";
import { recordHttpRequest, trackInFlight } from "../lib/metrics.js";
import { getRequestId, runWithRequestContext } from "../lib/request-context.js";
import "../types/express.types.js";

const REQUEST_ID_RE = /^[A-Za-z0-9_.:-]{8,64}$/;
const UNMATCHED = "unmatched";

export function acceptRequestId(raw: unknown): string {
  if (typeof raw === "string" && REQUEST_ID_RE.test(raw)) return raw;
  return randomUUID();
}

export function markRouteBase(base: string): RequestHandler {
  return (_req, res, next) => {
    res.locals.routeBase = base;
    next();
  };
}

export function restoreRequestContext(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (getRequestId() !== undefined) {
    next();
    return;
  }
  runWithRequestContext(String(res.locals.requestId), next);
}

function routeLabel(req: Request, res: Response): string {
  const path: unknown = req.route?.path;
  if (typeof path !== "string") return UNMATCHED;
  const base =
    typeof res.locals.routeBase === "string" ? res.locals.routeBase : "";
  return path === "/" && base !== "" ? base : `${base}${path}`;
}

function logLevel(
  status: number,
  durationMs: number,
): "error" | "warn" | "info" {
  if (status >= 500) return "error";
  return durationMs >= config.SLOW_REQUEST_MS ? "warn" : "info";
}

function finishRequest(
  req: Request,
  res: Response,
  startedAt: bigint,
  aborted: boolean,
): void {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  const route = routeLabel(req, res);
  const status = res.statusCode;
  const errorCode =
    typeof res.locals.errorCode === "string" ? res.locals.errorCode : undefined;
  recordHttpRequest({
    method: req.method,
    route,
    status,
    seconds: durationMs / 1000,
    errorCode,
  });
  const level = logLevel(status, durationMs);
  logger[level](
    {
      method: req.method,
      route,
      status,
      durationMs: Math.round(durationMs * 10) / 10,
      errorCode,
      userId: req.user?.sub,
      role: req.user?.role,
      aborted: aborted ? true : undefined,
      slow: level === "warn" ? true : undefined,
    },
    `${req.method} ${route} ${status} ${Math.round(durationMs)}ms`,
  );
}

export function observeRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId = acceptRequestId(req.header("x-request-id"));
  res.setHeader("X-Request-Id", requestId);
  res.locals.requestId = requestId;
  const startedAt = process.hrtime.bigint();
  const release = trackInFlight();
  let reported = false;
  const report = (aborted: boolean): void => {
    release();
    if (reported) return;
    reported = true;
    runWithRequestContext(requestId, () =>
      finishRequest(req, res, startedAt, aborted),
    );
  };
  res.once("finish", () => report(false));
  res.once("close", () => report(true));
  runWithRequestContext(requestId, next);
}
