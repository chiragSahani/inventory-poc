import { Router } from "express";

import {
  createPartController,
  importPartsController,
  getPartController,
  listPartsController,
  setPartSupplierController,
} from "../controllers/part.controller.js";
import {
  listMovesController,
  recordMoveController,
} from "../controllers/stock-move.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { uploadSheet } from "../middleware/upload.middleware.js";
import {
  createPartSchema,
  importPartsSchema,
  listPartsQuerySchema,
  setPartSupplierSchema,
} from "../validators/part.validator.js";
import { recordMoveSchema } from "../validators/stock-move.validator.js";

export const partsRouter = Router();

partsRouter.use(requireAuth);

partsRouter.post(
  "/",
  requireRole("admin", "manager"),
  validate(createPartSchema, "body"),
  createPartController,
);
partsRouter.post(
  "/import",
  requireRole("admin", "manager"),
  uploadSheet,
  validate(importPartsSchema, "multipart"),
  importPartsController,
);
const readRoles = requireRole("admin", "manager", "store", "mechanic");

partsRouter.patch(
  "/:sku",
  requireRole("admin", "manager"),
  validate(setPartSupplierSchema, "body"),
  setPartSupplierController,
);
partsRouter.get("/:sku", readRoles, getPartController);
partsRouter.get(
  "/",
  readRoles,
  validate(listPartsQuerySchema, "query"),
  listPartsController,
);

const moveRoles = requireRole("admin", "manager", "store");

partsRouter.post(
  "/:sku/moves",
  moveRoles,
  validate(recordMoveSchema, "body"),
  recordMoveController,
);
partsRouter.get(
  "/:sku/moves",
  moveRoles,
  validate(listPartsQuerySchema, "query"),
  listMovesController,
);
