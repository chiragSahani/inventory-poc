import { Schema, model, Types, type InferSchemaType } from "mongoose";

// One row per (user, Idempotency-Key). "started" reserves the key while the request runs; "done" keeps
// the answer so a retry gets the same response instead of repeating the work.
const idempotencySchema = new Schema(
  {
    key: { type: String, required: true },
    user_id: { type: Types.ObjectId, required: true },
    state: { type: String, enum: ["started", "done"], default: "started" },
    status_code: { type: Number },
    body: { type: Schema.Types.Mixed },
    created_at: { type: Date, default: Date.now },
  },
  { collection: "idempotency_keys" },
);

idempotencySchema.index({ user_id: 1, key: 1 }, { unique: true });
idempotencySchema.index({ created_at: 1 }, { expireAfterSeconds: 86_400 });

export type IdempotencyDoc = InferSchemaType<typeof idempotencySchema>;
export const IdempotencyKey = model("IdempotencyKey", idempotencySchema);
