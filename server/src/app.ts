import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";

import { config } from "./lib/env.js";
import { captureClientInfo } from "./middleware/client-info.middleware.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";
import {
  observeRequest,
  restoreRequestContext,
} from "./middleware/request-observer.middleware.js";
import { healthRouter } from "./routes/health.routes.js";
import { apiRouter } from "./routes/index.js";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(healthRouter);
  app.use(observeRequest);
  app.use(helmet());
  // Cookies ride along, so only the web app origin is allowed, never "*".
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  // A whole sheet of rows goes up in one request, so these two routes take a larger body.
  app.use("/api/parts/import", express.json({ limit: "4mb" }));
  app.use(express.json());
  app.use(restoreRequestContext);
  app.use(captureClientInfo);

  app.use("/api", apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
