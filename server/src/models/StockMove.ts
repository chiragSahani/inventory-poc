import { Schema, model, Types, type ClientSession, type Document, type InferSchemaType } from "mongoose";

import { DEPARTMENTS } from "../lib/departments.js";
import { announceMovement } from "../lib/movement-events.js";
import { Part } from "./Part.js";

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
      enum: [
        "opening",
        "receive",
        "issue",
        "return",
        "adjust",
        "reversal",
        "count",
        "transfer",
      ],
      required: true,
    },
    ref: { type: String },
    unit_cost: { type: Schema.Types.Decimal128 },
    by_user: { type: Types.ObjectId, ref: "AppUser" },
    department: { type: String, enum: DEPARTMENTS },
    supplier_id: { type: Types.ObjectId, ref: "Supplier" },
    reverses: { type: Types.ObjectId, ref: "StockMove" },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: false },
    collection: "stock_moves",
  },
);

stockMoveSchema.index({ sku: 1, created_at: 1 });
// Lets the whole-ledger sum per part (parts list, low stock) read the index alone.
stockMoveSchema.index({ sku: 1, qty: 1 });

// Every move also adds to its part's kept balance (parts.on_hand) in the same session, so lists read one field
// instead of summing the whole ledger. The ledger stays the truth: repairOnHand() rebuilds balances from it.
async function addToOnHand(docs: { sku: string; qty: number }[], session: ClientSession | null): Promise<void> {
  const bySku = new Map<string, number>();
  for (const d of docs) bySku.set(d.sku, (bySku.get(d.sku) ?? 0) + d.qty);
  const ops = [...bySku].map(([sku, qty]) => ({ updateOne: { filter: { _id: sku }, update: { $inc: { on_hand: qty } } } }));
  await Part.bulkWrite(ops as unknown as Parameters<typeof Part.bulkWrite>[0], { session: session ?? undefined });
}

stockMoveSchema.post("save", async (doc) => {
  await addToOnHand([doc], doc.$session());
  announceMovement(doc.sku);
});
// insertMany skips save hooks; bulk part adds and register imports write opening stock this way.
stockMoveSchema.post("insertMany", async (docs: (Document & { sku: string; qty: number })[]) => {
  if (docs.length === 0) return;
  await addToOnHand(docs, docs[0]!.$session());
  docs.forEach((d) => announceMovement(d.sku));
});
stockMoveSchema.index({ type: 1, created_at: -1 });
// A move can be reversed once: a second undo hits this index.
stockMoveSchema.index({ reverses: 1 }, { unique: true, sparse: true });
// receivedByPo looks moves up by purchase order id.
stockMoveSchema.index({ ref: 1, type: 1 });
// The "my day" receives list.
stockMoveSchema.index({ by_user: 1, type: 1, created_at: -1, _id: -1 });

export type StockMoveDoc = InferSchemaType<typeof stockMoveSchema>;
export const StockMove = model("StockMove", stockMoveSchema);
