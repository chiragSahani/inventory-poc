import type { NextFunction, Request, Response } from "express";

import {
  createCustomer,
  deleteCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} from "../services/customer.service.js";
import type {
  CreateCustomerInput,
  ListCustomersQuery,
  UpdateCustomerInput,
} from "../types/customer.types.js";
import { sendOk } from "../util/response.util.js";

export async function createCustomerController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    sendOk(res, await createCustomer(res.locals.validated as CreateCustomerInput), null, 201);
  } catch (err) {
    next(err);
  }
}

export async function listCustomersController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await listCustomers(res.locals.validated as ListCustomersQuery);
    // The store only picks a customer while scanning; it gets names, not contact details.
    const items = req.user?.role === "store" ? data.items.map(({ id, name, createdAt }) => ({ id, name, createdAt })) : data.items;
    sendOk(res, { ...data, items }, { page: data.page, limit: data.limit, total: data.total });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    sendOk(res, await getCustomer(String(req.params.id)));
  } catch (err) {
    next(err);
  }
}

export async function updateCustomerController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    sendOk(res, await updateCustomer(String(req.params.id), res.locals.validated as UpdateCustomerInput));
  } catch (err) {
    next(err);
  }
}

export async function deleteCustomerController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await deleteCustomer(String(req.params.id));
    sendOk(res, { deleted: true });
  } catch (err) {
    next(err);
  }
}
