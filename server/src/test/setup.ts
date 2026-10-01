import { randomUUID } from "node:crypto";

import { inject, beforeEach } from "vitest";

const baseUri = inject("mongoUri");
const dbName = `test_${randomUUID()}`;
const url = new URL(baseUri);
url.pathname = `/${dbName}`;
process.env.MONGO_URI = url.toString();
process.env.JWT_SECRET = randomUUID();
process.env.JWT_EXPIRES_IN = "8h";
process.env.PORT = "3000";

const mongoose = (await import("mongoose")).default;
const { AppUser } = await import("../models/AppUser.js");
const { LoginCode } = await import("../models/LoginCode.js");
const { RefreshToken } = await import("../models/RefreshToken.js");
const { LoginFailure } = await import("../models/LoginFailure.js");
const { Part } = await import("../models/Part.js");
const { StockMove } = await import("../models/StockMove.js");
const { IssueRequest } = await import("../models/IssueRequest.js");
const { Counter } = await import("../models/Counter.js");
const { Setting } = await import("../models/Setting.js");
const { Supplier } = await import("../models/Supplier.js");
const { PurchaseOrder } = await import("../models/PurchaseOrder.js");
const { InvoiceDraft } = await import("../models/InvoiceDraft.js");

await mongoose.connect(process.env.MONGO_URI);
await Promise.all([
  AppUser.init(),
  LoginCode.init(),
  RefreshToken.init(),
  LoginFailure.init(),
  Part.init(),
  StockMove.init(),
  IssueRequest.init(),
  Counter.init(),
  Setting.init(),
  Supplier.init(),
  PurchaseOrder.init(),
  InvoiceDraft.init(),
]);

beforeEach(async () => {
  await Promise.all([
    AppUser.deleteMany({}),
    LoginCode.deleteMany({}),
    RefreshToken.deleteMany({}),
    LoginFailure.deleteMany({}),
    Part.deleteMany({}),
    StockMove.deleteMany({}),
    IssueRequest.deleteMany({}),
    Counter.deleteMany({}),
    Setting.deleteMany({}),
    Supplier.deleteMany({}),
    PurchaseOrder.deleteMany({}),
    InvoiceDraft.deleteMany({}),
  ]);
});
