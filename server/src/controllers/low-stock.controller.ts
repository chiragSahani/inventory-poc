import type { NextFunction, Request, RequestHandler, Response } from "express";

import { getLowStock, placeOrders } from "../services/low-stock.service.js";
import type {
  LowStockStatus,
  OrderItemInput,
} from "../types/low-stock.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function handler(run: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

export const lowStockController = handler(async (_req, res) => {
  const { status } = res.locals.validated as { status: LowStockStatus };
  const { items, totals, oldestOrderedAt } = await getLowStock(status);
  sendOk(res, items, {
    page: 1,
    limit: items.length,
    total: items.length,
    totals: { ...totals },
    oldestOrderedAt,
  });
});

export const placeOrdersController = handler(async (req, res) => {
  if (!req.user) throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  const { items } = res.locals.validated as { items: OrderItemInput[] };
  sendOk(res, await placeOrders(items, req.user.sub), null, 201);
});
