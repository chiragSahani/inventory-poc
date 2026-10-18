import type { NextFunction, Request, Response } from "express";

import {
  addPartImage,
  createPart,
  getPartImage,
  getPartBySku,
  listParts,
  updatePart,
} from "../services/part.service.js";
import { maskFor } from "../util/money-mask.js";
import { sendBinary, sendOk } from "../util/response.util.js";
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
    const input = maskFor(req.user?.role, res.locals.validated as CreatePartInput);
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
    const input = maskFor(req.user?.role, res.locals.validated as UpdatePartInput);
    sendOk(res, await updatePart(String(req.params.sku), input, req.user?.role === "admin"));
  } catch (err) {
    next(err);
  }
}

export async function addPartImageController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = res.locals.partImage as { buffer: Buffer; type: string; name: string };
    sendOk(res, await addPartImage(file), null, 201);
  } catch (err) {
    next(err);
  }
}

export async function partImageController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = await getPartImage(String(req.params.id));
    sendBinary(res, file.data, file.type, { "Content-Disposition": "inline" });
  } catch (err) {
    next(err);
  }
}
