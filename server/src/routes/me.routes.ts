import { Router } from "express";

import { meController } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export const meRouter = Router();

meRouter.get("/", requireAuth, meController);
