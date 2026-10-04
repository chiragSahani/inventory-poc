import { Router } from "express";

import {
  healthController,
  readyController,
} from "../controllers/health.controller.js";

export const healthRouter = Router();

healthRouter.get("/healthz", healthController);
healthRouter.get("/readyz", readyController);
