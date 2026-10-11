import { Router } from "express";

import {
  createCustomerController,
  deleteCustomerController,
  getCustomerController,
  listCustomersController,
  updateCustomerController,
} from "../controllers/customer.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createCustomerSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
} from "../validators/customer.validator.js";

export const customersRouter = Router();

const readers = requireRole("admin", "manager", "store");

customersRouter.use(requireAuth);

customersRouter.get("/", readers, validate(listCustomersQuerySchema, "query"), listCustomersController);
customersRouter.post("/", readers, validate(createCustomerSchema, "body"), createCustomerController);
customersRouter.get("/:id", readers, getCustomerController);
customersRouter.patch(
  "/:id",
  requireRole("admin", "manager"),
  validate(updateCustomerSchema, "body"),
  updateCustomerController,
);
customersRouter.delete("/:id", requireRole("admin"), deleteCustomerController);
