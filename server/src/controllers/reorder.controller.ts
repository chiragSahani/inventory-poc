import type { NextFunction, Request, RequestHandler, Response } from "express";

import {
  createReorder,
  listReorders,
  setReorderStatus,
} from "../services/reorder.service.js";
import type { ReorderStatus } from "../types/reorder.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function handler(run: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

export const createReorderController = handler(async (req, res) => {
  if (!req.user) throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  const body = res.locals.validated as { sku: string; qty?: number; note?: string };
  const { reorder, created } = await createReorder({ ...body, userId: req.user.sub });
  sendOk(res, reorder, null, created ? 201 : 200);
});

export const listReordersController = handler(async (_req, res) => {
  const { status } = res.locals.validated as { status: ReorderStatus };
  const items = await listReorders(status);
  sendOk(res, items, { page: 1, limit: items.length, total: items.length });
});

export const patchReorderController = handler(async (req, res) => {
  const { status } = res.locals.validated as { status: "ordered" | "dismissed" };
  sendOk(res, await setReorderStatus(String(req.params.id), status));
});
