import { Schema, model, Types, type InferSchemaType } from "mongoose";

// "Tell the owner" that a part needs ordering. No supplier is contacted and no purchase order is made.
const reorderSchema = new Schema(
  {
    sku: { type: String, required: true },
    qty: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: "qty must be an integer" },
    },
    note: { type: String },
    requested_by: { type: Types.ObjectId, ref: "AppUser", required: true },
    status: {
      type: String,
      enum: ["open", "ordered", "dismissed", "received"],
      default: "open",
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "reorder_requests",
  },
);

// One open request per part: asking again returns the one that is already open.
reorderSchema.index({ sku: 1 }, { unique: true, partialFilterExpression: { status: "open" } });
reorderSchema.index({ status: 1, created_at: -1 });
// The low-stock and request-list lookups ask per part for an "ordered" request.
reorderSchema.index({ sku: 1, status: 1 });

export type ReorderDoc = InferSchemaType<typeof reorderSchema>;
export const ReorderRequest = model("ReorderRequest", reorderSchema);
