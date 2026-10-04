import type { NextFunction, Request, RequestHandler, Response } from "express";

import {
  getInbox,
  getLowStock,
  getMyDay,
  getRequests,
  getRecentMovements,
  getSummary,
} from "../services/dashboard.service.js";
import { decideIssueRequest } from "../services/issue-request.service.js";
import { undoIssueDecision } from "../services/issue-request-undo.service.js";
import type { RequestQuery } from "../repositories/request-list.repository.js";
import type { AuthUser } from "../types/auth.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function currentUser(req: Request): AuthUser {
  if (!req.user)
    throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  return req.user;
}

function handler(
  run: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

const query = <T>(res: Response): T => res.locals.validated as T;

export const summaryController = handler(async (_req, res) => {
  sendOk(res, await getSummary());
});

export const pendingRequestsController = handler(async (_req, res) => {
  const q = query<RequestQuery>(res);
  const { items, total, totals, mechanics } = await getRequests(q);
  sendOk(res, items, { page: q.page, limit: q.limit, total, totals, mechanics });
});

export const lowStockController = handler(async (_req, res) => {
  const { limit } = query<{ limit: number }>(res);
  const { items, total } = await getLowStock(limit);
  sendOk(res, items, { page: 1, limit, total });
});

export const movementsController = handler(async (req, res) => {
  const q = query<{ by?: "me"; limit?: number }>(res);
  if (q.by === "me") {
    const limit = q.limit ?? 50;
    const items = await getMyDay(currentUser(req).sub, limit);
    sendOk(res, items, { page: 1, limit, total: items.length });
    return;
  }
  // The shared feed is for people who approve, not for the store.
  if (currentUser(req).role === "store")
    throw new AppError("FORBIDDEN", 403, "You don't have permission to do this.");
  const limit = q.limit ?? 3;
  const items = await getRecentMovements(limit);
  sendOk(res, items, { page: 1, limit, total: items.length });
});

export const inboxController = handler(async (_req, res) => {
  const { unread, limit } = query<{ unread: "true" | "false"; limit: number }>(
    res,
  );
  const { items, total } = await getInbox(unread === "true", limit);
  sendOk(res, items, { page: 1, limit, total });
});

function decide(approve: boolean): RequestHandler {
  return handler(async (req, res) => {
    const user = currentUser(req);
    const body = res.locals.validated as { reason?: string } | undefined;
    const result = await decideIssueRequest({
      id: String(req.params.id),
      role: user.role === "admin" ? "admin" : "manager",
      approve,
      via: "app",
      userId: user.sub,
      reason: body?.reason,
    });
    sendOk(res, result);
  });
}

export const approveController = decide(true);
export const declineController = decide(false);

export const undoController = handler(async (req, res) => {
  sendOk(
    res,
    await undoIssueDecision(String(req.params.id), currentUser(req).sub),
  );
});
