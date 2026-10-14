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

// Only the owner adds or changes customers. The store sees names only, for the scanner's picker.
const readers = requireRole("admin", "manager", "store");
const staff = requireRole("admin", "manager");
const owner = requireRole("admin");

customersRouter.use(requireAuth);

customersRouter.get("/", readers, validate(listCustomersQuerySchema, "query"), listCustomersController);
customersRouter.post("/", owner, validate(createCustomerSchema, "body"), createCustomerController);
customersRouter.get("/:id", staff, getCustomerController);
customersRouter.patch(
  "/:id",
  owner,
  validate(updateCustomerSchema, "body"),
  updateCustomerController,
);
customersRouter.delete("/:id", owner, deleteCustomerController);
