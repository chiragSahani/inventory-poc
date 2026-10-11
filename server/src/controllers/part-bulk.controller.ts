import type { NextFunction, Request, Response } from "express";

import { importBulk, validateBulk } from "../services/part-bulk.service.js";
import { deletePart, nextPartCode } from "../services/part-admin.service.js";
import type {
  BulkValidateInput,
  OnExisting,
} from "../types/parts-bulk.types.js";
import { maskFor } from "../util/money-mask.js";
import { sendOk } from "../util/response.util.js";

export async function validateBulkController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await validateBulk(maskFor(req.user?.role, res.locals.validated as BulkValidateInput)));
  } catch (err) {
    next(err);
  }
}

export async function importBulkController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // Only the owner may set prices; anyone else's Price column is dropped.
    const input = maskFor(req.user?.role, res.locals.validated as BulkValidateInput & {
      onExisting: OnExisting;
    });
    sendOk(res, await importBulk({ ...input, userId: String(req.user?.sub) }));
  } catch (err) {
    next(err);
  }
}

export async function nextCodeController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, { code: await nextPartCode() });
  } catch (err) {
    next(err);
  }
}

export async function deletePartController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await deletePart(String(req.params.sku));
    sendOk(res, { deleted: true });
  } catch (err) {
    next(err);
  }
}
