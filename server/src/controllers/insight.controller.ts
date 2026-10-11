import type { NextFunction, Request, RequestHandler, Response } from "express";

import { clearDashboardCache, getDashboard, type DashboardQuery } from "../services/insight-dashboard.service.js";
import { getPartHistory, getPartPurchases } from "../services/insight-part.service.js";
import { acceptSuggestedReorder, getInsight, getSummary, recomputeAll } from "../services/insight.service.js";
import { sendOk } from "../util/response.util.js";

function handler(run: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

export const partInsightController = handler(async (req, res) => {
  sendOk(res, await getInsight(String(req.params.sku)));
});

export const acceptReorderController = handler(async (req, res) => {
  sendOk(res, await acceptSuggestedReorder(String(req.params.sku)));
});

export const summaryController = handler(async (_req, res) => {
  sendOk(res, await getSummary());
});

export const runController = handler(async (_req, res) => {
  const result = await recomputeAll();
  clearDashboardCache();
  sendOk(res, result);
});

export const dashboardController = handler(async (_req, res) => {
  sendOk(res, await getDashboard(res.locals.validated as DashboardQuery));
});

export const partHistoryController = handler(async (req, res) => {
  sendOk(res, await getPartHistory(String(req.params.sku)));
});

export const partPurchasesController = handler(async (req, res) => {
  const items = await getPartPurchases(String(req.params.sku));
  sendOk(res, items, { page: 1, limit: items.length, total: items.length });
});
