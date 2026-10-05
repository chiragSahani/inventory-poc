import { Schema, model, Types, type InferSchemaType } from "mongoose";

const appUserSchema = new Schema(
  {
    name: { type: String, required: true },
    role: {
      type: String,
      enum: ["admin", "manager", "store", "mechanic", "supplier"],
      required: true,
    },
    wa_phone: { type: String, unique: true, sparse: true },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      unique: true,
      sparse: true,
    },
    password_hash: { type: String, select: false },
    supplier_id: { type: Types.ObjectId, ref: "Supplier" },
    active: { type: Boolean, default: true },
    invite_hash: { type: String, select: false },
    invite_expires_at: { type: Date },
    last_active_at: { type: Date },
    first_name: { type: String, trim: true },
    last_name: { type: String, trim: true },
    job_title: { type: String, trim: true },
    avatar_id: { type: Types.ObjectId, ref: "PartImage" },
    preferences: {
      type: new Schema(
        {
          number_format: { type: String, enum: ["indian", "international"], default: "indian" },
          scan_mode: { type: String, enum: ["issue", "receive"], default: "issue" },
          sound: { type: Boolean, default: true },
          sidebar: { type: String, enum: ["remember", "expanded", "collapsed"], default: "remember" },
          density: { type: String, enum: ["comfortable", "compact"], default: "comfortable" },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    // Which events show up in the app for this person. Anything not listed is on.
    notify_in_app: { type: Map, of: Boolean, default: () => ({}) },
    daily_summary: { type: String, enum: ["off", "08:00", "18:00"], default: "off" },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "app_users",
  },
);

appUserSchema.index({ invite_hash: 1 }, { sparse: true });

export type AppUserDoc = InferSchemaType<typeof appUserSchema>;
export const AppUser = model("AppUser", appUserSchema);
