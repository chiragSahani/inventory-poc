import { Router } from "express";

import {
  createReorderController,
  listReordersController,
  patchReorderController,
} from "../controllers/reorder.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createReorderSchema,
  listReordersQuerySchema,
  patchReorderSchema,
} from "../validators/reorder.validator.js";

export const reordersRouter = Router();

reordersRouter.use(requireAuth);

reordersRouter.post(
  "/",
  requireRole("store", "manager", "admin"),
  validate(createReorderSchema, "body"),
  createReorderController,
);
reordersRouter.get(
  "/",
  requireRole("admin", "manager", "store"),
  validate(listReordersQuerySchema, "query"),
  listReordersController,
);
reordersRouter.patch(
  "/:id",
  requireRole("admin", "manager"),
  validate(patchReorderSchema, "body"),
  patchReorderController,
);
