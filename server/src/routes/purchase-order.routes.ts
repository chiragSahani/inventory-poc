import { Router } from "express";

import {
  createPurchaseOrderController,
  getPurchaseOrderController,
  listPurchaseOrdersController,
  poActionController,
} from "../controllers/purchase-order.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import {
  createPurchaseOrderSchema,
  listPurchaseOrdersQuerySchema,
  supplierActionSchema,
} from "../validators/purchase-order.validator.js";

export const purchaseOrdersRouter = Router();

const buyers = requireRole("admin", "manager", "store");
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
purchaseOrdersRouter.get("/:id", readers, getPurchaseOrderController);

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
