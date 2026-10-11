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
const { IdempotencyKey } = await import("../models/IdempotencyKey.js");
const { ReorderRequest } = await import("../models/ReorderRequest.js");
const { Part } = await import("../models/Part.js");
const { StockMove } = await import("../models/StockMove.js");
const { IssueRequest } = await import("../models/IssueRequest.js");
const { Counter } = await import("../models/Counter.js");
const { Setting } = await import("../models/Setting.js");
const { Supplier } = await import("../models/Supplier.js");
const { Customer } = await import("../models/Customer.js");
const { PurchaseOrder } = await import("../models/PurchaseOrder.js");
const { InvoiceDraft } = await import("../models/InvoiceDraft.js");
const { StockCount } = await import("../models/StockCount.js");
const { PartInsight } = await import("../models/PartInsight.js");
const { PartAlias } = await import("../models/PartAlias.js");
const limiters = await import("../middleware/rate-limit.middleware.js");

await mongoose.connect(process.env.MONGO_URI);
await Promise.all([
  AppUser.init(),
  LoginCode.init(),
  RefreshToken.init(),
  LoginFailure.init(),
  IdempotencyKey.init(),
  ReorderRequest.init(),
  Part.init(),
  StockMove.init(),
  IssueRequest.init(),
  Counter.init(),
  Setting.init(),
  Supplier.init(),
  Customer.init(),
  PurchaseOrder.init(),
  InvoiceDraft.init(),
]);

// The per-IP limiters keep counts in memory for the whole test file; start each test with a clean slate.
const TEST_IPS = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];
const allLimiters = [
  limiters.loginLimiter,
  limiters.codeSendLimiter,
  limiters.codeVerifyLimiter,
  limiters.refreshLimiter,
  limiters.passwordChangeLimiter,
  limiters.apiLimiter,
];

beforeEach(async () => {
  for (const limiter of allLimiters) {
    for (const ip of TEST_IPS) await limiter.resetKey(ip);
  }
  await Promise.all([
    AppUser.deleteMany({}),
    LoginCode.deleteMany({}),
    RefreshToken.deleteMany({}),
    LoginFailure.deleteMany({}),
    IdempotencyKey.deleteMany({}),
    ReorderRequest.deleteMany({}),
    Part.deleteMany({}),
    StockMove.deleteMany({}),
    IssueRequest.deleteMany({}),
    Counter.deleteMany({}),
    Setting.deleteMany({}),
    Supplier.deleteMany({}),
    Customer.deleteMany({}),
    PurchaseOrder.deleteMany({}),
    InvoiceDraft.deleteMany({}),
    StockCount.deleteMany({}),
    PartInsight.deleteMany({}),
    PartAlias.deleteMany({}),
  ]);
});
