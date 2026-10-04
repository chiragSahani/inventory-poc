import type { NextFunction, Request, RequestHandler, Response } from "express";

import { undoIssueRequest } from "../services/issue-request-undo.service.js";
import {
  listMechanics,
  lookupPartByCode,
  undoReceive,
} from "../services/scan.service.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function userId(req: Request): string {
  if (!req.user) throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  return req.user.sub;
}

function handler(run: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

export const partByCodeController = handler(async (req, res) => {
  sendOk(res, await lookupPartByCode(String(req.params.code)));
});

export const mechanicsController = handler(async (_req, res) => {
  const items = await listMechanics();
  sendOk(res, items, { page: 1, limit: items.length, total: items.length });
});

export const undoMoveController = handler(async (req, res) => {
  sendOk(
    res,
    await undoReceive(String(req.params.sku), String(req.params.moveId), userId(req)),
  );
});

export const undoRequestController = handler(async (req, res) => {
  sendOk(res, await undoIssueRequest(String(req.params.id), userId(req)));
});
