import { Schema, model, type InferSchemaType } from "mongoose";

const customerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    phone: { type: String },
    email: { type: String },
    gstin: { type: String },
    address: { type: String },
    notes: { type: String },
    active: { type: Boolean, default: true },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "customers",
  },
);

// One live customer per name, ignoring case; a deleted customer frees the name.
customerSchema.index(
  { name: 1 },
  { unique: true, collation: { locale: "en", strength: 2 }, partialFilterExpression: { active: true } },
);

export type CustomerDoc = InferSchemaType<typeof customerSchema>;
export const Customer = model("Customer", customerSchema);
