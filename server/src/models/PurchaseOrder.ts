import { Schema, model, Types, type InferSchemaType } from "mongoose";

import { announceMovement } from "../lib/movement-events.js";

const lineSchema = new Schema(
  {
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
    // Money as a plain number with two decimals: a PO line is a quote, the ledger keeps the exact cost.
    rate: { type: Number, min: 0 },
    gst_rate: { type: Number, enum: [0, 5, 12, 18, 28] },
  },
  { _id: false },
);

const purchaseOrderSchema = new Schema(
  {
    _id: { type: String, required: true },
    // Missing on a draft the store raised; the owner picks the vendor before it is sent.
    supplier_id: { type: Types.ObjectId, ref: "Supplier" },
    lines: { type: [lineSchema], default: [] },
    summary: { type: String },
    stage: {
      type: String,
      enum: ["draft", "ordered", "transit", "received"],
      default: "draft",
    },
    held: { type: Boolean, default: false },
    cant_supply: { type: Boolean, default: false },
    created_by: { type: Types.ObjectId, ref: "AppUser" },
    approved_by: { type: Types.ObjectId, ref: "AppUser" },
    ordered_at: { type: Date },
    confirmed_at: { type: Date },
    dispatched_at: { type: Date },
    expected_on: { type: Date },
    received_at: { type: Date },
    cancelled_at: { type: Date },
    // Kept in step with the ledger by syncPoReceipts, so the list can filter on it.
    any_received: { type: Boolean, default: false },
    notes: { type: String },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "purchase_orders",
    _id: false,
  },
);

purchaseOrderSchema.index({ supplier_id: 1, created_at: -1 });
purchaseOrderSchema.index({ created_at: -1 });
// Status tabs filter on stage and list newest first; the part page finds orders by line sku.
purchaseOrderSchema.index({ stage: 1, created_at: -1 });
purchaseOrderSchema.index({ "lines.sku": 1 });

// Sending, cancelling, closing or "can't supply" changes what is on order, which the part insights store. Every
// order write is a findOneAndUpdate, so this catches them all. Receipts announce through their stock moves.
const ON_ORDER_FIELDS = ["stage", "cancelled_at", "cant_supply"];
purchaseOrderSchema.post("findOneAndUpdate", function (doc: { lines: { sku: string }[] } | null) {
  const set = (this.getUpdate() as { $set?: Record<string, unknown> } | null)?.$set ?? {};
  if (doc && ON_ORDER_FIELDS.some((k) => k in set)) new Set(doc.lines.map((l) => l.sku)).forEach(announceMovement);
});

export type PurchaseOrderDoc = InferSchemaType<typeof purchaseOrderSchema>;
export const PurchaseOrder = model("PurchaseOrder", purchaseOrderSchema);
