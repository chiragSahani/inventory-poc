import type { Request, RequestHandler, Response } from "express";

import {
  approveCount,
  cancelCount,
  countCsv,
  countSummary,
  createCount,
  finishCounting,
  getCount,
  listCounts,
  recordCount,
  reopenCount,
  type CreateCountInput,
} from "../services/stock-count.service.js";
import { seesMoney } from "../util/money-mask.js";
import { AppError } from "../util/app-error.js";
import { sendBinary, sendOk } from "../util/response.util.js";

function handler(run: (req: Request, res: Response, userId: string) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    if (!req.user) return next(new AppError("UNAUTHORIZED", 401, "Please log in again."));
    run(req, res, req.user.sub).catch(next);
  };
}
const id = (req: Request): string => String(req.params.id);

export const listCountsController = handler(async (_req, res) => {
  const { items, due } = await listCounts();
  sendOk(res, items, { page: 1, limit: items.length, total: items.length, due });
});
export const countSummaryController = handler(async (_req, res) => sendOk(res, await countSummary()));
export const createCountController = handler(async (_req, res, user) => sendOk(res, await createCount(res.locals.validated as CreateCountInput, user), null, 201));
export const getCountController = handler(async (req, res) => sendOk(res, await getCount(id(req))));
export const recordCountController = handler(async (req, res, user) =>
  sendOk(res, await recordCount(id(req), String(req.params.sku), (res.locals.validated as { counted: number }).counted, user)),
);
export const finishCountController = handler(async (req, res) => sendOk(res, await finishCounting(id(req))));
export const reopenCountController = handler(async (req, res) => sendOk(res, await reopenCount(id(req))));
export const cancelCountController = handler(async (req, res) => sendOk(res, await cancelCount(id(req))));
export const approveCountController = handler(async (req, res, user) => sendOk(res, await approveCount(id(req), user)));
export const exportCountController = handler(async (req, res) => {
  const { filename, csv } = await countCsv(id(req), seesMoney(req.user?.role));
  sendBinary(res, csv, "text/csv; charset=utf-8", { "Content-Disposition": `attachment; filename="${filename}"` });
});
