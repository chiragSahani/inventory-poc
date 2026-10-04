import { Router } from "express";

import {
  lowStockController,
  placeOrdersController,
} from "../controllers/low-stock.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  lowStockQuerySchema,
  placeOrdersSchema,
} from "../validators/low-stock.validator.js";

export const lowStockRouter = Router();

lowStockRouter.use(requireAuth);

lowStockRouter.get(
  "/",
  requireRole("admin", "manager", "store"),
  validate(lowStockQuerySchema, "query"),
  lowStockController,
);

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.post(
  "/",
  requireRole("admin", "manager"),
  validate(placeOrdersSchema, "body"),
  placeOrdersController,
);
