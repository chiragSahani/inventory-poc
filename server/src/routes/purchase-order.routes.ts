import { Router } from "express";

import {
  createPurchaseOrderController,
  getPurchaseOrderController,
  listPurchaseOrdersController,
  poActionController,
} from "../controllers/purchase-order.controller.js";
import {
  cancelPoController,
  closePoController,
  fromLowStockController,
  partOptionsController,
  receivePoController,
  sendPoController,
  sharePoController,
  updatePoController,
} from "../controllers/purchase-order-flow.controller.js";
import { idempotent } from "../middleware/idempotency.middleware.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import {
  createPurchaseOrderSchema,
  fromLowStockSchema,
  listPurchaseOrdersQuerySchema,
  receivePurchaseOrderSchema,
  shareQuerySchema,
  supplierActionSchema,
  updatePurchaseOrderSchema,
} from "../validators/purchase-order.validator.js";

export const purchaseOrdersRouter = Router();

const buyers = requireRole("admin", "manager", "store");
const staff = requireRole("admin", "manager");
const readers = requireRole("admin", "manager", "store", "supplier");
const adminOnly = requireRole("admin");
const supplierOnly = requireRole("supplier");

purchaseOrdersRouter.use(requireAuth);

purchaseOrdersRouter.post(
  "/",
  buyers,
  validate(createPurchaseOrderSchema, "body"),
  createPurchaseOrderController,
);
purchaseOrdersRouter.get(
  "/",
  readers,
  validate(listPurchaseOrdersQuerySchema, "query"),
  listPurchaseOrdersController,
);
purchaseOrdersRouter.post("/from-low-stock", staff, validate(fromLowStockSchema, "body"), fromLowStockController);
purchaseOrdersRouter.get("/part-options", buyers, partOptionsController);
purchaseOrdersRouter.get("/:id", readers, getPurchaseOrderController);
purchaseOrdersRouter.get("/:id/share", adminOnly, validate(shareQuerySchema, "query"), sharePoController);
purchaseOrdersRouter.patch("/:id", staff, validate(updatePurchaseOrderSchema, "body"), updatePoController);
purchaseOrdersRouter.post("/:id/send", staff, validate(supplierActionSchema, "body"), sendPoController);
purchaseOrdersRouter.post("/:id/cancel", staff, validate(emptyBodySchema, "body"), cancelPoController);
purchaseOrdersRouter.post("/:id/close", staff, validate(emptyBodySchema, "body"), closePoController);
purchaseOrdersRouter.post(
  "/:id/receive",
  requireRole("admin", "manager", "store"),
  idempotent,
  validate(receivePurchaseOrderSchema, "body"),
  receivePoController,
);

for (const action of ["approve", "hold"] as const) {
  purchaseOrdersRouter.post(
    `/:id/${action}`,
    adminOnly,
    validate(emptyBodySchema, "body"),
    poActionController(action),
  );
}
for (const action of ["confirm", "dispatch"] as const) {
  purchaseOrdersRouter.post(
    `/:id/${action}`,
    supplierOnly,
    validate(supplierActionSchema, "body"),
    poActionController(action),
  );
}
purchaseOrdersRouter.post(
  "/:id/cant-supply",
  supplierOnly,
  validate(emptyBodySchema, "body"),
  poActionController("cant-supply"),
);
