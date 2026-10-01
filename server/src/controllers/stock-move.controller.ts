import type { NextFunction, Request, Response } from "express";

import { listMoves, recordMove } from "../services/stock.service.js";
import type { ListPartsQuery } from "../types/part.types.js";
import type { ManualMoveType } from "../types/stock-move.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

export async function recordMoveController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user)
      throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
    const body = res.locals.validated as {
      type: ManualMoveType;
      qty: number;
      ref?: string;
    };
    const result = await recordMove({
      ...body,
      sku: String(req.params.sku),
      byUser: req.user.sub,
    });
    sendOk(res, result, null, 201);
  } catch (err) {
    next(err);
  }
}

export async function listMovesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { page, limit } = res.locals.validated as ListPartsQuery;
    const { items, total } = await listMoves(
      String(req.params.sku),
      page,
      limit,
    );
    sendOk(res, items, { page, limit, total });
  } catch (err) {
    next(err);
  }
}
