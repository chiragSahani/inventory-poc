import { Router } from "express";

import { exportReportController, getReportController, listReportsController } from "../controllers/report.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { reportQuerySchema } from "../validators/report.validator.js";

export const reportsRouter = Router();

// Stock values and vendor spend: for the owner and managers only.
reportsRouter.use(requireAuth, requireRole("admin", "manager"));

reportsRouter.get("/", listReportsController);
reportsRouter.get("/:id", validate(reportQuerySchema, "query"), getReportController);
reportsRouter.get("/:id/export", validate(reportQuerySchema, "query"), exportReportController);
