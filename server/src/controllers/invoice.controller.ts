import type { NextFunction, Request, RequestHandler, Response } from "express";

import {
  applyInvoice,
  getInvoice,
  getInvoiceFile,
  listInvoices,
  partOptions,
  uploadInvoice,
} from "../services/invoice.service.js";
import type {
  ApplyInput,
  InvoiceListQuery,
  InvoiceType,
} from "../types/invoice.types.js";
import { AppError } from "../util/app-error.js";
import { sendBinary, sendOk } from "../util/response.util.js";

function handler(run: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

export const listInvoicesController = handler(async (_req, res) => {
  const { items, totals, suppliers, mailbox } = await listInvoices(
    res.locals.validated as InvoiceListQuery,
  );
  sendOk(res, items, { page: 1, limit: items.length, total: items.length, totals, suppliers, mailbox });
});

export const getInvoiceController = handler(async (req, res) => {
  sendOk(res, await getInvoice(String(req.params.id)));
});

export const invoiceFileController = handler(async (req, res) => {
  const file = await getInvoiceFile(String(req.params.id));
  sendBinary(res, file.data, file.type, { "Content-Disposition": "inline" });
});

export const applyInvoiceController = handler(async (req, res) => {
  if (!req.user) throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  sendOk(res, await applyInvoice(String(req.params.id), res.locals.validated as ApplyInput, req.user.sub));
});

export const uploadInvoiceController = handler(async (_req, res) => {
  const { body } = res.locals.validated as {
    body: { supplier: string; invoiceNo: string; type: InvoiceType };
  };
  const file = res.locals.invoiceFile as { buffer: Buffer; type: string; name: string };
  sendOk(res, await uploadInvoice({ ...body, file }), null, 201);
});

export const partOptionsController = handler(async (_req, res) => {
  const items = await partOptions();
  sendOk(res, items, { page: 1, limit: items.length, total: items.length });
});
