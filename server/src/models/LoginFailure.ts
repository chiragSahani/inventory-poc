import { Schema, model, type InferSchemaType } from "mongoose";

const loginFailureSchema = new Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    window_ends: { type: Date, default: null },
    locked_until: { type: Date, default: null },
    expires_at: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
  },
  { collection: "login_failures" },
);

export type LoginFailureDoc = InferSchemaType<typeof loginFailureSchema>;
export const LoginFailure = model("LoginFailure", loginFailureSchema);
