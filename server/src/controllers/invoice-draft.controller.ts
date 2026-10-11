import type { NextFunction, Request, Response } from "express";

import {
  createInvoiceDraft,
  getInvoiceDraft,
  listInvoiceDrafts,
  matchLine,
  rejectInvoiceDraft,
} from "../services/invoice-draft.service.js";
import { postInvoice } from "../services/invoice-posting.service.js";
import type {
  CreateInvoiceDraftInput,
  ListInvoiceDraftsQuery,
} from "../types/invoice-draft.types.js";
import { AppError } from "../util/app-error.js";
import { maskFor } from "../util/money-mask.js";
import { sendOk } from "../util/response.util.js";

type CreateBody = Omit<CreateInvoiceDraftInput, "receivedFrom">;

export async function createInvoiceDraftController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = maskFor(req.user?.role, res.locals.validated as CreateBody);
    sendOk(
      res,
      await createInvoiceDraft({ ...body, receivedFrom: "app" }),
      null,
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listInvoiceDraftsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = res.locals.validated as ListInvoiceDraftsQuery;
    const { items, total } = await listInvoiceDrafts(query);
    sendOk(res, items, { page: query.page, limit: query.limit, total });
  } catch (err) {
    next(err);
  }
}

export async function getInvoiceDraftController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await getInvoiceDraft(String(req.params.id)));
  } catch (err) {
    next(err);
  }
}

export async function matchLineController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const raw = String(req.params.index);
    if (!/^\d+$/.test(raw))
      throw new AppError("NOT_FOUND", 404, "Line not found.");
    const { sku } = res.locals.validated as { sku: string | null };
    sendOk(res, await matchLine(String(req.params.id), Number(raw), sku));
  } catch (err) {
    next(err);
  }
}

export async function rejectInvoiceDraftController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await rejectInvoiceDraft(String(req.params.id)));
  } catch (err) {
    next(err);
  }
}

export async function postInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user)
      throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
    const result = await postInvoice({
      id: String(req.params.id),
      userId: req.user.sub,
    });
    sendOk(res, result);
  } catch (err) {
    next(err);
  }
}
