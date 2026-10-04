import { Router } from "express";

import {
  createSupplierController,
  deleteSupplierController,
  getSupplierController,
  listSuppliersController,
  supplierOverviewController,
  updateSupplierController,
} from "../controllers/supplier.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createSupplierSchema,
  listSuppliersQuerySchema,
  updateSupplierSchema,
} from "../validators/supplier.validator.js";

export const suppliersRouter = Router();

const writers = requireRole("admin", "manager");
const readers = requireRole("admin", "manager", "store");

suppliersRouter.use(requireAuth);

suppliersRouter.post(
  "/",
  writers,
  validate(createSupplierSchema, "body"),
  createSupplierController,
);
suppliersRouter.get(
  "/",
  readers,
  validate(listSuppliersQuerySchema, "query"),
  listSuppliersController,
);
suppliersRouter.get("/:id/overview", readers, supplierOverviewController);
suppliersRouter.get("/:id", readers, getSupplierController);
suppliersRouter.patch(
  "/:id",
  writers,
  validate(updateSupplierSchema, "body"),
  updateSupplierController,
);

suppliersRouter.delete("/:id", requireRole("admin"), deleteSupplierController);
