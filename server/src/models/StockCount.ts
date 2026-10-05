import { Schema, model, Types, type InferSchemaType } from "mongoose";

const lineSchema = new Schema(
  {
    sku: { type: String, required: true },
    // Set when the part is counted: what the ledger said at that moment, and what a unit cost.
    // Kept off the screen until then, so the count is blind.
    expected: { type: Number },
    counted: { type: Number, min: 0 },
    cost: { type: Number },
    counted_by: { type: Types.ObjectId, ref: "AppUser" },
    counted_at: { type: Date },
  },
  { _id: false },
);

const stockCountSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    scope_type: { type: String, enum: ["location", "category", "abc", "random"], required: true },
    scope_value: { type: String },
    status: { type: String, enum: ["open", "review", "approved", "cancelled"], default: "open" },
    lines: { type: [lineSchema], default: [] },
    created_by: { type: Types.ObjectId, ref: "AppUser" },
    approved_by: { type: Types.ObjectId, ref: "AppUser" },
    approved_at: { type: Date },
    accuracy_pct: { type: Number },
    variance_net: { type: Number },
    variance_gross: { type: Number },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, collection: "stock_counts", _id: false },
);

stockCountSchema.index({ created_at: -1 });
stockCountSchema.index({ status: 1, approved_at: -1 });

export type StockCountDoc = InferSchemaType<typeof stockCountSchema>;
export const StockCount = model("StockCount", stockCountSchema);
