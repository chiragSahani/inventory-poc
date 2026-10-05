import { Schema, Types, model, type InferSchemaType } from "mongoose";

const refreshTokenSchema = new Schema(
  {
    token_hash: { type: String, required: true, unique: true },
    user_id: { type: Types.ObjectId, required: true },
    family_id: { type: String, required: true, index: true },
    keep_signed_in: { type: Boolean, required: true },
    expires_at: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
    used_at: { type: Date, default: null },
    revoked_at: { type: Date, default: null },
    user_agent: { type: String },
    ip: { type: String },
    created_at: { type: Date, default: Date.now },
  },
  { collection: "refresh_tokens" },
);

export type RefreshTokenDoc = InferSchemaType<typeof refreshTokenSchema>;
export const RefreshToken = model("RefreshToken", refreshTokenSchema);
