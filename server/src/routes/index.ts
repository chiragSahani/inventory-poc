import { Router } from "express";

import { markRouteBase } from "../middleware/request-observer.middleware.js";
import { authRouter } from "./auth.routes.js";
import { dashboardRouter } from "./dashboard.routes.js";
import { insightsRouter } from "./insight.routes.js";
import { invoiceDraftsRouter } from "./invoice-draft.routes.js";
import { invoicesRouter } from "./invoice.routes.js";
import { issueRequestsRouter } from "./issue-request.routes.js";
import { labelsRouter } from "./label.routes.js";
import { lowStockRouter, ordersRouter } from "./low-stock.routes.js";
import { meRouter } from "./me.routes.js";
import { partsRouter } from "./part.routes.js";
import { purchaseOrdersRouter } from "./purchase-order.routes.js";
import { reordersRouter } from "./reorder.routes.js";
import { reportsRouter } from "./report.routes.js";
import { storeRouter } from "./store.routes.js";
import { stockCountsRouter } from "./stock-count.routes.js";
import { suppliersRouter } from "./supplier.routes.js";
import { customersRouter } from "./customer.routes.js";
import { usersRouter } from "./user.routes.js";

export const apiRouter = Router();

apiRouter.use("/auth", markRouteBase("/api/auth"), authRouter);
apiRouter.use("/me", markRouteBase("/api/me"), meRouter);
apiRouter.use("/store", markRouteBase("/api/store"), storeRouter);
apiRouter.use("/parts", markRouteBase("/api/parts"), partsRouter);
apiRouter.use("/labels", markRouteBase("/api/labels"), labelsRouter);
apiRouter.use(
  "/issue-requests",
  markRouteBase("/api/issue-requests"),
  issueRequestsRouter,
);
apiRouter.use("/suppliers", markRouteBase("/api/suppliers"), suppliersRouter);
apiRouter.use("/customers", markRouteBase("/api/customers"), customersRouter);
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
apiRouter.use("/users", markRouteBase("/api/users"), usersRouter);
apiRouter.use("/reorders", reordersRouter);
apiRouter.use("/low-stock", markRouteBase("/api/low-stock"), lowStockRouter);
apiRouter.use("/orders", markRouteBase("/api/orders"), ordersRouter);
apiRouter.use("/invoices", markRouteBase("/api/invoices"), invoicesRouter);
apiRouter.use("/stock-counts", markRouteBase("/api/stock-counts"), stockCountsRouter);
apiRouter.use("/reports", markRouteBase("/api/reports"), reportsRouter);
apiRouter.use("/insights", markRouteBase("/api/insights"), insightsRouter);
