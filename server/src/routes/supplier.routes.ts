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

// Only the owner adds or changes vendors. The store sees names only, for the scanner's picker.
const writers = requireRole("admin");
const staff = requireRole("admin", "manager");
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
suppliersRouter.get("/:id/overview", staff, supplierOverviewController);
suppliersRouter.get("/:id", staff, getSupplierController);
suppliersRouter.patch(
  "/:id",
  writers,
  validate(updateSupplierSchema, "body"),
  updateSupplierController,
);

suppliersRouter.delete("/:id", requireRole("admin"), deleteSupplierController);
