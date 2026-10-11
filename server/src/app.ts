import compression from "compression";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";

import { config } from "./lib/env.js";
import { captureClientInfo } from "./middleware/client-info.middleware.js";
import { apiLimiter } from "./middleware/rate-limit.middleware.js";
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
  if (config.TRUST_PROXY !== undefined) app.set("trust proxy", config.TRUST_PROXY);
  app.use(healthRouter);
  app.use(observeRequest);
  // The API only answers JSON and files, so nothing it sends may load or frame anything.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
    }),
  );
  app.use(compression());
  // Cookies ride along, so only the web app origin is allowed, never "*".
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use("/api", apiLimiter);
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
