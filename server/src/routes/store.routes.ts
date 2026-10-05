import { Router } from "express";

import { getServicesController, getStoreController, saveStoreController } from "../controllers/profile.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { storeSettingsSchema } from "../validators/profile.validator.js";

export const storeRouter = Router();

storeRouter.use(requireAuth);
storeRouter.get("/", requireRole("admin", "manager"), getStoreController);
storeRouter.put("/", requireRole("admin"), validate(storeSettingsSchema, "body"), saveStoreController);
storeRouter.get("/services", requireRole("admin", "manager"), getServicesController);
