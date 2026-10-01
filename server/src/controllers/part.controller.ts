import type { NextFunction, Request, Response } from "express";

import {
  commitImport,
  previewImport,
} from "../services/part-import.service.js";
import {
  createPart,
  getPartBySku,
  listParts,
  setPartSupplier,
} from "../services/part.service.js";
import { sendOk } from "../util/response.util.js";
import type { UploadedSheet } from "../middleware/upload.middleware.js";
import type { ImportMapping } from "../types/part-import.types.js";
import type { CreatePartInput, ListPartsQuery } from "../types/part.types.js";

export async function createPartController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as CreatePartInput;
    const result = await createPart(input);
    sendOk(res, result, null, 201);
  } catch (err) {
    next(err);
  }
}

export async function getPartController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await getPartBySku(String(req.params.sku));
    sendOk(res, result);
  } catch (err) {
    next(err);
  }
}

export async function listPartsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = res.locals.validated as ListPartsQuery;
    const { items, total } = await listParts(query.page, query.limit);
    sendOk(res, items, { page: query.page, limit: query.limit, total });
  } catch (err) {
    next(err);
  }
}

export async function setPartSupplierController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { supplierId } = res.locals.validated as {
      supplierId: string | null;
    };
    sendOk(res, await setPartSupplier(String(req.params.sku), supplierId));
  } catch (err) {
    next(err);
  }
}

interface ImportRequest {
  query: { mode: "preview" | "commit" };
  body: { mapping?: ImportMapping };
}

export async function importPartsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { query, body } = res.locals.validated as ImportRequest;
    const { buffer, kind } = res.locals.upload as UploadedSheet;
    const result =
      query.mode === "preview"
        ? await previewImport({ buffer, kind, mapping: body.mapping })
        : await commitImport({
            buffer,
            kind,
            mapping: body.mapping as ImportMapping,
            userId: String(req.user?.sub),
          });
    sendOk(res, result);
  } catch (err) {
    next(err);
  }
}
