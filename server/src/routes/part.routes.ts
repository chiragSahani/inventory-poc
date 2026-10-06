import { Router } from "express";

import {
  addPartImageController,
  createPartController,
  getPartController,
  listPartsController,
  partImageController,
  updatePartController,
} from "../controllers/part.controller.js";
import {
  deletePartController,
  importBulkController,
  nextCodeController,
  validateBulkController,
} from "../controllers/part-bulk.controller.js";
import {
  partLabelController,
  partQrController,
} from "../controllers/label.controller.js";
import {
  partByCodeController,
  undoMoveController,
} from "../controllers/scan.controller.js";
import {
  listMovesController,
  recordMoveController,
} from "../controllers/stock-move.controller.js";
import { idempotent } from "../middleware/idempotency.middleware.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { uploadPartImage } from "../middleware/part-image-upload.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createPartSchema,
  listPartsQuerySchema,
  partSearchQuerySchema,
  updatePartSchema,
} from "../validators/part.validator.js";
import { bulkImportSchema, bulkValidateSchema } from "../validators/part-bulk.validator.js";
import { partLabelQuerySchema } from "../validators/label.validator.js";
import { emptyBodySchema } from "../validators/common.validator.js";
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
  "/import/validate",
  requireRole("admin", "manager"),
  validate(bulkValidateSchema, "body"),
  validateBulkController,
);
partsRouter.post(
  "/import",
  requireRole("admin", "manager"),
  idempotent,
  validate(bulkImportSchema, "body"),
  importBulkController,
);
partsRouter.post("/images", requireRole("admin", "manager"), uploadPartImage, addPartImageController);
partsRouter.get("/next-code", requireRole("admin", "manager"), nextCodeController);
partsRouter.delete("/:sku", requireRole("admin"), deletePartController);
const readRoles = requireRole("admin", "manager", "store", "mechanic");

partsRouter.patch(
  "/:sku",
  requireRole("admin", "manager"),
  validate(updatePartSchema, "body"),
  updatePartController,
);
partsRouter.get("/images/:id", readRoles, partImageController);
partsRouter.get("/by-code/:code", readRoles, partByCodeController);
partsRouter.get("/:sku", readRoles, getPartController);
partsRouter.get("/:sku/qr.svg", readRoles, partQrController("svg"));
partsRouter.get("/:sku/qr.png", readRoles, partQrController("png"));
partsRouter.get(
  "/:sku/label.pdf",
  requireRole("admin", "manager", "store"),
  validate(partLabelQuerySchema, "query"),
  partLabelController,
);
partsRouter.get(
  "/",
  readRoles,
  validate(partSearchQuerySchema, "query"),
  listPartsController,
);

const moveRoles = requireRole("admin", "manager", "store");

// The store never adds stock directly: it scans a delivery as a receipt, and a manager or the owner approves it.
partsRouter.post(
  "/:sku/moves",
  requireRole("admin", "manager"),
  idempotent,
  validate(recordMoveSchema, "body"),
  recordMoveController,
);
partsRouter.post(
  "/:sku/moves/:moveId/undo",
  requireRole("admin", "manager"),
  validate(emptyBodySchema, "body"),
  undoMoveController,
);
partsRouter.get(
  "/:sku/moves",
  moveRoles,
  validate(listPartsQuerySchema, "query"),
  listMovesController,
);
