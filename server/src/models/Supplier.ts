import { Schema, model, type InferSchemaType } from "mongoose";

const supplierSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    wa_phone: { type: String },
    gstin: { type: String },
    contact_name: { type: String },
    email: { type: String },
    payment_terms: { type: String },
    blacklisted: { type: Boolean, default: false },
    blacklist_reason: { type: String },
    blacklisted_at: { type: Date },
    lead_days: {
      type: Number,
      default: 7,
      validate: {
        validator: Number.isInteger,
        message: "lead_days must be an integer",
      },
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "suppliers",
  },
);

export type SupplierDoc = InferSchemaType<typeof supplierSchema>;
export const Supplier = model("Supplier", supplierSchema);
