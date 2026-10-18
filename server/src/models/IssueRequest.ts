import { Schema, model, Types, type InferSchemaType } from "mongoose";

import { DEPARTMENTS } from "../lib/departments.js";

const approvalSchema = new Schema(
  {
    role: { type: String, enum: ["manager", "admin"], required: true },
    ok: { type: Boolean, required: true },
    via: { type: String },
    reason: { type: String },
    user_id: { type: Types.ObjectId, ref: "AppUser" },
    decided_at: { type: Date, required: true },
  },
  { _id: false },
);

const issueRequestSchema = new Schema(
  {
    _id: { type: String, required: true },
    sku: { type: String, required: true },
    qty: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "qty must be an integer",
      },
    },
    requested_by: { type: Types.ObjectId, ref: "AppUser", required: true },
    machine: { type: String },
    requested_by_name: { type: String },
    // Who scanned it. A manager's scan waits for the owner; missing on old requests, which were the store's.
    requested_by_role: { type: String, enum: ["store", "manager", "admin"] },
    // Where the request came from. A WhatsApp request is the same record, made by a service function.
    // Stock out goes to a department, stock in comes from a vendor (supplier).
    department: { type: String, enum: DEPARTMENTS },
    supplier_id: { type: Types.ObjectId, ref: "Supplier" },
    channel: { type: String, enum: ["counter", "whatsapp"], default: "counter" },
    reason: { type: String },
    via: { type: String },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "cancelled"],
      default: "pending",
    },
    // "receive" is stock coming in: a storekeeper's scan of a delivery waits for the same approval, then adds stock.
    kind: { type: String, enum: ["issue", "receive"], default: "issue" },
    // The purchase order a receipt counts against, like "PO-0007".
    ref: { type: String },
    unusual: { type: Boolean, default: false },
    auto_reason: { type: String, default: null },
    approvals: { type: [approvalSchema], default: [] },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: false },
    collection: "issue_requests",
    _id: false,
  },
);

issueRequestSchema.index({ sku: 1, status: 1 });
issueRequestSchema.index({ requested_by: 1, created_at: -1 });
issueRequestSchema.index({ created_at: -1 });
// Request tabs: filter by status, page by time with _id as the tie-break.
issueRequestSchema.index({ status: 1, created_at: 1, _id: 1 });

export type IssueRequestDoc = InferSchemaType<typeof issueRequestSchema>;
export const IssueRequest = model("IssueRequest", issueRequestSchema);
