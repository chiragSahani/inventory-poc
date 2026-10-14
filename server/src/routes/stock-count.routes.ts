import { Router } from "express";

import {
  approveCountController,
  cancelCountController,
  countSummaryController,
  createCountController,
  exportCountController,
  finishCountController,
  getCountController,
  listCountsController,
  recordCountController,
  reopenCountController,
} from "../controllers/stock-count.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import { createCountSchema, recordCountSchema } from "../validators/stock-count.validator.js";

export const stockCountsRouter = Router();

// Counting stock by hand is the owner's job only.
stockCountsRouter.use(requireAuth, requireRole("admin"));

stockCountsRouter.get("/", listCountsController);
stockCountsRouter.get("/summary", countSummaryController);
stockCountsRouter.post("/", validate(createCountSchema, "body"), createCountController);
stockCountsRouter.get("/:id", getCountController);
stockCountsRouter.get("/:id/export.csv", exportCountController);
stockCountsRouter.put("/:id/lines/:sku", validate(recordCountSchema, "body"), recordCountController);
stockCountsRouter.post("/:id/finish", validate(emptyBodySchema, "body"), finishCountController);
stockCountsRouter.post("/:id/reopen", validate(emptyBodySchema, "body"), reopenCountController);
stockCountsRouter.post("/:id/cancel", validate(emptyBodySchema, "body"), cancelCountController);
stockCountsRouter.post("/:id/approve", validate(emptyBodySchema, "body"), approveCountController);
