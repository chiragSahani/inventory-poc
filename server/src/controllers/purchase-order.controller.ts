import type { NextFunction, Request, Response } from "express";

import { transitionPurchaseOrder } from "../services/purchase-order.service.js";
import { createDraft } from "../services/purchase-order-flow.service.js";
import { listPoViews, viewOf } from "../services/purchase-order-view.service.js";
import type { AuthUser } from "../types/auth.types.js";
import type {
  ListPurchaseOrdersQuery,
  PoAction,
  PoLine,
} from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";
import { maskFor } from "../util/money-mask.js";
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
    const body = maskFor(
      req.user?.role,
      res.locals.validated as {
        supplierId?: string;
        lines: PoLine[];
        expectedOn?: string;
        notes?: string;
      },
    );
    if (req.user?.role === "store" && body.supplierId)
      throw new AppError("FORBIDDEN", 403, "The owner picks the vendor for this order.");
    const po = await createDraft(body, currentUser(req).sub);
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
    const { items, total, totals } = await listPoViews(currentUser(req), query);
    sendOk(res, items, { page: query.page, limit: query.limit, total, totals });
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
    sendOk(res, await viewOf(String(req.params.id), currentUser(req)));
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
