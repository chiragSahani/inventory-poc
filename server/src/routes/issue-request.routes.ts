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

// The store, a manager or the owner scans at the counter. The store's scans wait for a manager or the owner,
// a manager's for the owner, and the owner's need no approval.
const scanners = requireRole("store", "manager", "admin");

issueRequestsRouter.post(
  "/",
  scanners,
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
  scanners,
  validate(emptyBodySchema, "body"),
  undoRequestController,
);
issueRequestsRouter.post(
  "/:id/decision",
  requireRole("manager", "admin"),
  validate(decisionSchema, "body"),
  decideIssueRequestController,
);
