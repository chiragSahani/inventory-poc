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

// The store raises requests at the counter. A manager or the owner can issue too: theirs settle at once.
const storeOnly = requireRole("store", "manager", "admin");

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
