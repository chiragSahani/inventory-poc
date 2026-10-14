import { Router } from "express";

import {
  applyInvoiceController,
  checkInvoiceController,
  checkMailboxController,
  readInvoiceController,
  suggestPartsController,
  getInvoiceController,
  invoiceFileController,
  listInvoicesController,
  partOptionsController,
  uploadInvoiceController,
} from "../controllers/invoice.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { uploadInvoiceFile } from "../middleware/invoice-upload.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  applyInvoiceSchema,
  checkInvoiceSchema,
  readInvoiceSchema,
  invoiceListQuerySchema,
  suggestSchema,
  uploadInvoiceSchema,
} from "../validators/invoice.validator.js";

export const invoicesRouter = Router();

const staff = requireRole("admin", "manager");

invoicesRouter.use(requireAuth);

invoicesRouter.get("/", staff, validate(invoiceListQuerySchema, "query"), listInvoicesController);
// The store needs the part names too, to raise a purchase order.
invoicesRouter.get("/part-options", requireRole("admin", "manager", "store"), partOptionsController);
invoicesRouter.post(
  "/upload",
  staff,
  uploadInvoiceFile,
  validate(uploadInvoiceSchema, "multipart"),
  uploadInvoiceController,
);
invoicesRouter.post("/mailbox/check", requireRole("admin"), validate(emptyBodySchema, "body"), checkMailboxController);
invoicesRouter.post("/suggest", staff, validate(suggestSchema, "body"), suggestPartsController);
invoicesRouter.post("/:id/read", staff, validate(readInvoiceSchema, "body"), readInvoiceController);
invoicesRouter.post("/:id/check", staff, validate(checkInvoiceSchema, "body"), checkInvoiceController);
invoicesRouter.get("/:id", staff, getInvoiceController);
invoicesRouter.get("/:id/file", requireRole("admin"), invoiceFileController);
invoicesRouter.post(
  "/:id/apply",
  requireRole("admin"),
  validate(applyInvoiceSchema, "body"),
  applyInvoiceController,
);
