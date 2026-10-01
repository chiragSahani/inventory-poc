import type { NextFunction, Request, Response } from "express";

import {
  createPurchaseOrder,
  transitionPurchaseOrder,
} from "../services/purchase-order.service.js";
import { getPo, listPos } from "../services/purchase-order-query.service.js";
import type { AuthUser } from "../types/auth.types.js";
import type {
  ListPurchaseOrdersQuery,
  PoAction,
  PoLine,
} from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function currentUser(req: Request): AuthUser {
  if (!req.user)
    throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  return req.user;
}

export async function createPurchaseOrderController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = res.locals.validated as {
      supplierId: string;
      lines: PoLine[];
    };
    const po = await createPurchaseOrder({
      ...body,
      createdBy: currentUser(req).sub,
    });
    sendOk(res, po, null, 201);
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseOrdersController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = res.locals.validated as ListPurchaseOrdersQuery;
    const { items, total } = await listPos(currentUser(req), query);
    sendOk(res, items, { page: query.page, limit: query.limit, total });
  } catch (err) {
    next(err);
  }
}

export async function getPurchaseOrderController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await getPo(String(req.params.id), currentUser(req)));
  } catch (err) {
    next(err);
  }
}

export function poActionController(
  action: PoAction,
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  return async (req, res, next): Promise<void> => {
    try {
      const body = (res.locals.validated ?? {}) as { expectedOn?: string };
      const result = await transitionPurchaseOrder({
        id: String(req.params.id),
        action,
        user: currentUser(req),
        expectedOn: body.expectedOn,
      });
      sendOk(res, result);
    } catch (err) {
      next(err);
    }
  };
}
