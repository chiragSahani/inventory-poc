import type { NextFunction, Request, Response } from "express";

import {
  commitImport,
  previewImport,
} from "../services/part-import.service.js";
import {
  createPart,
  getPartBySku,
  listParts,
  updatePart,
} from "../services/part.service.js";
import { sendOk } from "../util/response.util.js";
import type { UploadedSheet } from "../middleware/upload.middleware.js";
import type { ImportMapping } from "../types/part-import.types.js";
import type {
  CreatePartInput,
  PartSearchQuery,
  UpdatePartInput,
} from "../types/part.types.js";

export async function createPartController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as CreatePartInput;
    const result = await createPart(input, String(req.user?.sub));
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
    const query = res.locals.validated as PartSearchQuery;
    const data = await listParts(query);
    sendOk(res, data, {
      page: data.page,
      limit: data.limit,
      total: data.total,
    });
  } catch (err) {
    next(err);
  }
}

export async function updatePartController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as UpdatePartInput;
    sendOk(res, await updatePart(String(req.params.sku), input));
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
