import { Router } from "express";

import { authRouter } from "./auth.routes.js";
import { invoiceDraftsRouter } from "./invoice-draft.routes.js";
import { issueRequestsRouter } from "./issue-request.routes.js";
import { labelsRouter } from "./label.routes.js";
import { meRouter } from "./me.routes.js";
import { partsRouter } from "./part.routes.js";
import { purchaseOrdersRouter } from "./purchase-order.routes.js";
import { suppliersRouter } from "./supplier.routes.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/me", meRouter);
apiRouter.use("/parts", partsRouter);
apiRouter.use("/labels", labelsRouter);
apiRouter.use("/issue-requests", issueRequestsRouter);
apiRouter.use("/suppliers", suppliersRouter);
apiRouter.use("/purchase-orders", purchaseOrdersRouter);
apiRouter.use("/invoice-drafts", invoiceDraftsRouter);
