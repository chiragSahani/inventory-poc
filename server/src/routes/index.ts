import { Router } from "express";

import { markRouteBase } from "../middleware/request-observer.middleware.js";
import { authRouter } from "./auth.routes.js";
import { dashboardRouter } from "./dashboard.routes.js";
import { invoiceDraftsRouter } from "./invoice-draft.routes.js";
import { issueRequestsRouter } from "./issue-request.routes.js";
import { labelsRouter } from "./label.routes.js";
import { meRouter } from "./me.routes.js";
import { partsRouter } from "./part.routes.js";
import { purchaseOrdersRouter } from "./purchase-order.routes.js";
import { reordersRouter } from "./reorder.routes.js";
import { suppliersRouter } from "./supplier.routes.js";
import { usersRouter } from "./user.routes.js";

export const apiRouter = Router();

apiRouter.use("/auth", markRouteBase("/api/auth"), authRouter);
apiRouter.use("/me", markRouteBase("/api/me"), meRouter);
apiRouter.use("/parts", markRouteBase("/api/parts"), partsRouter);
apiRouter.use("/labels", markRouteBase("/api/labels"), labelsRouter);
apiRouter.use(
  "/issue-requests",
  markRouteBase("/api/issue-requests"),
  issueRequestsRouter,
);
apiRouter.use("/suppliers", markRouteBase("/api/suppliers"), suppliersRouter);
apiRouter.use(
  "/purchase-orders",
  markRouteBase("/api/purchase-orders"),
  purchaseOrdersRouter,
);
apiRouter.use(
  "/invoice-drafts",
  markRouteBase("/api/invoice-drafts"),
  invoiceDraftsRouter,
);
apiRouter.use(dashboardRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/reorders", reordersRouter);
