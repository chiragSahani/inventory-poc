import { Schema, model, Types, type InferSchemaType } from "mongoose";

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
  },
  { _id: false },
);

const purchaseOrderSchema = new Schema(
  {
    _id: { type: String, required: true },
    supplier_id: { type: Types.ObjectId, ref: "Supplier", required: true },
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
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "purchase_orders",
    _id: false,
  },
);

purchaseOrderSchema.index({ supplier_id: 1, created_at: -1 });
purchaseOrderSchema.index({ created_at: -1 });

export type PurchaseOrderDoc = InferSchemaType<typeof purchaseOrderSchema>;
export const PurchaseOrder = model("PurchaseOrder", purchaseOrderSchema);
