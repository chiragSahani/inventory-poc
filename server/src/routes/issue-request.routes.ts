import { Router } from "express";

import {
  createIssueRequestController,
  decideIssueRequestController,
  getIssueRequestController,
  listIssueRequestsController,
} from "../controllers/issue-request.controller.js";
import {
  undoRequestController,
} from "../controllers/scan.controller.js";
import { emptyBodySchema } from "../validators/common.validator.js";
import { idempotent } from "../middleware/idempotency.middleware.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createIssueRequestSchema,
  decisionSchema,
  listIssueRequestsQuerySchema,
} from "../validators/issue-request.validator.js";

export const issueRequestsRouter = Router();

const anyStaff = requireRole("mechanic", "store", "manager", "admin");

issueRequestsRouter.use(requireAuth);

// Only the store creates requests at the counter. Mechanic requests will come from the WhatsApp
// handler through a service function, not this route.
const storeOnly = requireRole("store");

issueRequestsRouter.post(
  "/",
  storeOnly,
  idempotent,
  validate(createIssueRequestSchema, "body"),
  createIssueRequestController,
);
issueRequestsRouter.get(
  "/",
  anyStaff,
  validate(listIssueRequestsQuerySchema, "query"),
  listIssueRequestsController,
);
issueRequestsRouter.get("/:id", anyStaff, getIssueRequestController);
issueRequestsRouter.post(
  "/:id/undo",
  storeOnly,
  validate(emptyBodySchema, "body"),
  undoRequestController,
);
issueRequestsRouter.post(
  "/:id/decision",
  requireRole("manager", "admin"),
  validate(decisionSchema, "body"),
  decideIssueRequestController,
);
