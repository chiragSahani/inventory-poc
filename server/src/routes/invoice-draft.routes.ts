import { Router } from "express";

import {
  createInvoiceDraftController,
  getInvoiceDraftController,
  listInvoiceDraftsController,
  matchLineController,
  postInvoiceController,
  rejectInvoiceDraftController,
} from "../controllers/invoice-draft.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import {
  createInvoiceDraftSchema,
  listInvoiceDraftsQuerySchema,
  matchLineSchema,
} from "../validators/invoice-draft.validator.js";

export const invoiceDraftsRouter = Router();

const staff = requireRole("admin", "manager", "store");

invoiceDraftsRouter.use(requireAuth);

invoiceDraftsRouter.post(
  "/",
  staff,
  validate(createInvoiceDraftSchema, "body"),
  createInvoiceDraftController,
);
invoiceDraftsRouter.get(
  "/",
  staff,
  validate(listInvoiceDraftsQuerySchema, "query"),
  listInvoiceDraftsController,
);
invoiceDraftsRouter.get("/:id", staff, getInvoiceDraftController);
invoiceDraftsRouter.patch(
  "/:id/lines/:index",
  requireRole("admin", "manager"),
  validate(matchLineSchema, "body"),
  matchLineController,
);
invoiceDraftsRouter.post(
  "/:id/reject",
  requireRole("admin", "manager"),
  validate(emptyBodySchema, "body"),
  rejectInvoiceDraftController,
);
invoiceDraftsRouter.post(
  "/:id/post",
  requireRole("admin"),
  validate(emptyBodySchema, "body"),
  postInvoiceController,
);
