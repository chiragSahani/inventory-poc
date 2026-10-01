import { Schema, model, type InferSchemaType } from "mongoose";

const loginCodeSchema = new Schema(
  {
    email: { type: String, required: true, unique: true },
    code_hash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expires_at: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
    created_at: { type: Date, default: Date.now },
  },
  { collection: "login_codes" },
);

export type LoginCodeDoc = InferSchemaType<typeof loginCodeSchema>;
export const LoginCode = model("LoginCode", loginCodeSchema);
