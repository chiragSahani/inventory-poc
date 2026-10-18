import type { Request, RequestHandler, Response } from "express";

import {
  cancelPo,
  closePo,
  receivePo,
  sendPo,
  updateDraft,
  type PoDraftInput,
} from "../services/purchase-order-flow.service.js";
import { createFromLowStock, type LowStockPoItem } from "../services/purchase-order-lowstock.service.js";
import { partOptions } from "../services/purchase-order-query.service.js";
import { poPdf, poText } from "../services/purchase-order-share.service.js";
import { viewOf } from "../services/purchase-order-view.service.js";
import { AppError } from "../util/app-error.js";
import { maskFor } from "../util/money-mask.js";
import { sendBinary, sendOk } from "../util/response.util.js";
import type { AuthUser } from "../types/auth.types.js";

function handler(run: (req: Request, res: Response, user: AuthUser) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    if (!req.user) return next(new AppError("UNAUTHORIZED", 401, "Please log in again."));
    run(req, res, req.user).catch(next);
  };
}

const id = (req: Request): string => String(req.params.id);

export const partOptionsController = handler(async (_req, res) => {
  const items = await partOptions();
  sendOk(res, items, { page: 1, limit: items.length, total: items.length });
});

export const updatePoController = handler(async (req, res, user) => {
  sendOk(res, await updateDraft(id(req), maskFor(user.role, res.locals.validated as PoDraftInput), user));
});

export const sendPoController = handler(async (req, res, user) => {
  const body = (res.locals.validated ?? {}) as { expectedOn?: string };
  sendOk(res, await sendPo(id(req), user, body.expectedOn));
});

export const cancelPoController = handler(async (req, res, user) => {
  sendOk(res, await cancelPo(id(req), user));
});

export const closePoController = handler(async (req, res, user) => {
  sendOk(res, await closePo(id(req), user));
});

export const receivePoController = handler(async (req, res, user) => {
  const body = res.locals.validated as { lines: { sku: string; qty: number }[] };
  sendOk(res, await receivePo(id(req), body.lines, user));
});

export const sharePoController = handler(async (req, res, user) => {
  const view = await viewOf(id(req), user);
  const { format } = res.locals.validated as { format: "text" | "pdf" };
  if (format === "pdf") {
    sendBinary(res, await poPdf(view), "application/pdf", { "Content-Disposition": `inline; filename="${view.id}.pdf"` });
    return;
  }
  sendOk(res, { text: poText(view) });
});

export const fromLowStockController = handler(async (_req, res, user) => {
  const body = res.locals.validated as { items: LowStockPoItem[] };
  sendOk(res, await createFromLowStock(body.items, user.sub), null, 201);
});
