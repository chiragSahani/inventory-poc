import { Schema, model, Types, type InferSchemaType } from "mongoose";

const appUserSchema = new Schema(
  {
    name: { type: String, required: true },
    role: {
      type: String,
      enum: ["admin", "manager", "store", "mechanic", "supplier"],
      required: true,
    },
    wa_phone: { type: String, required: true, unique: true },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      unique: true,
      sparse: true,
    },
    password_hash: { type: String, required: true, select: false },
    supplier_id: { type: Types.ObjectId, ref: "Supplier" },
    active: { type: Boolean, default: true },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "app_users",
  },
);

export type AppUserDoc = InferSchemaType<typeof appUserSchema>;
export const AppUser = model("AppUser", appUserSchema);
