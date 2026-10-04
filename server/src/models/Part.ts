import { Schema, model, Types, type InferSchemaType } from "mongoose";

const partSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    part_no: { type: String },
    category: { type: String },
    machine: { type: String },
    rack: { type: String },
    supplier_id: { type: Types.ObjectId, ref: "Supplier" },
    supplier_ids: { type: [Types.ObjectId], ref: "Supplier", default: [] },
    lead_days: { type: Number },
    min_stock: { type: Number },
    life_days: { type: Number },
    criticality: { type: String, enum: ["Vital", "Essential", "Desirable"] },
    tracking: { type: String, enum: ["bulk", "serial"], default: "bulk" },
    price: { type: Schema.Types.Decimal128 },
    price_source: { type: String },
    price_at: { type: Date },
    printed_at: { type: Date },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "parts",
    _id: false,
  },
);

partSchema.index({ min_stock: 1 });
partSchema.index({ part_no: 1 });
partSchema.index({ supplier_ids: 1 });
partSchema.index({ category: 1 });
partSchema.index({ printed_at: 1 });

export type PartDoc = InferSchemaType<typeof partSchema>;
export const Part = model("Part", partSchema);
