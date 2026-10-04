import { Schema, model, Types, type InferSchemaType } from "mongoose";

const stockMoveSchema = new Schema(
  {
    sku: { type: String, required: true },
    qty: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: "qty must be an integer",
      },
    },
    type: {
      type: String,
      enum: ["opening", "receive", "issue", "return", "adjust", "reversal"],
      required: true,
    },
    ref: { type: String },
    unit_cost: { type: Schema.Types.Decimal128 },
    by_user: { type: Types.ObjectId, ref: "AppUser" },
    reverses: { type: Types.ObjectId, ref: "StockMove" },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: false },
    collection: "stock_moves",
  },
);

stockMoveSchema.index({ sku: 1, created_at: 1 });
stockMoveSchema.index({ type: 1, created_at: -1 });
// A move can be reversed once: a second undo hits this index.
stockMoveSchema.index({ reverses: 1 }, { unique: true, sparse: true });

export type StockMoveDoc = InferSchemaType<typeof stockMoveSchema>;
export const StockMove = model("StockMove", stockMoveSchema);
