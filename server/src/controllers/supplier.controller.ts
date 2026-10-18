import type { NextFunction, Request, Response } from "express";

import { supplierOverview } from "../services/supplier-overview.service.js";
import {
  createSupplier,
  deleteSupplier,
  getSupplier,
  listSuppliers,
  updateSupplier,
} from "../services/supplier.service.js";
import type {
  CreateSupplierInput,
  UpdateSupplierInput,
} from "../types/supplier.types.js";
import type { ListPartsQuery } from "../types/part.types.js";
import { sendOk } from "../util/response.util.js";

export async function createSupplierController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as CreateSupplierInput;
    sendOk(res, await createSupplier(input), null, 201);
  } catch (err) {
    next(err);
  }
}

export async function listSuppliersController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { page, limit } = res.locals.validated as ListPartsQuery;
    const { items, total } = await listSuppliers(page, limit);
    // The store only picks a vendor while scanning; it gets names, not contact details.
    const rows = req.user?.role === "store" ? items.map(({ id, name, blacklisted }) => ({ id, name, blacklisted })) : items;
    sendOk(res, rows, { page, limit, total });
  } catch (err) {
    next(err);
  }
}

export async function getSupplierController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await getSupplier(String(req.params.id)));
  } catch (err) {
    next(err);
  }
}

export async function updateSupplierController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = res.locals.validated as UpdateSupplierInput;
    sendOk(res, await updateSupplier(String(req.params.id), input));
  } catch (err) {
    next(err);
  }
}

export async function deleteSupplierController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await deleteSupplier(String(req.params.id));
    sendOk(res, { deleted: true });
  } catch (err) {
    next(err);
  }
}

export async function supplierOverviewController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendOk(res, await supplierOverview(String(req.params.id)));
  } catch (err) {
    next(err);
  }
}
