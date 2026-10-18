import type { NextFunction, Request, Response } from "express";

import {
  createIssueRequest,
  decideIssueRequest,
} from "../services/issue-request.service.js";
import {
  getIssueRequest,
  listIssueRequests,
} from "../services/issue-request-query.service.js";
import type { Department } from "../lib/departments.js";
import type { AuthUser } from "../types/auth.types.js";
import type { ListIssueRequestsQuery } from "../types/issue-request.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function currentUser(req: Request): AuthUser {
  if (!req.user)
    throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  return req.user;
}

export async function createIssueRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = res.locals.validated as {
      sku: string;
      qty: number;
      machine?: string;
      requestedByName?: string;
      reason?: string;
      kind?: "issue" | "receive";
      ref?: string;
      department?: Department;
      supplierId?: string;
    };
    const user = currentUser(req);
    const result = await createIssueRequest({
      ...body,
      via: "app",
      requireVendor: true,
      requestedBy: user.sub,
      requesterRole: user.role === "admin" || user.role === "manager" ? user.role : "store",
    });
    sendOk(res, result, null, 201);
  } catch (err) {
    next(err);
  }
}

export async function listIssueRequestsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { page, limit, status } = res.locals
      .validated as ListIssueRequestsQuery;
    const user = currentUser(req);
    const { items, total } = await listIssueRequests(
      user.role,
      user.sub,
      status,
      page,
      limit,
    );
    sendOk(res, items, { page, limit, total });
  } catch (err) {
    next(err);
  }
}

export async function getIssueRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = currentUser(req);
    sendOk(
      res,
      await getIssueRequest(String(req.params.id), user.role, user.sub),
    );
  } catch (err) {
    next(err);
  }
}

export async function decideIssueRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { approve } = res.locals.validated as { approve: boolean };
    const user = currentUser(req);
    const role = user.role === "admin" ? "admin" : "manager";
    const result = await decideIssueRequest({
      id: String(req.params.id),
      role,
      approve,
      via: "app",
      userId: user.sub,
    });
    sendOk(res, result);
  } catch (err) {
    next(err);
  }
}
