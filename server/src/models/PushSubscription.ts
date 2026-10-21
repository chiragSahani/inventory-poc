import { Schema, Types, model, type InferSchemaType } from "mongoose";

// One row per browser that turned phone alerts on. The endpoint is unique, so a shared phone belongs to
// whoever signed in on it last.
const pushSubscriptionSchema = new Schema(
  {
    endpoint: { type: String, required: true, unique: true },
    user_id: { type: Types.ObjectId, ref: "AppUser", required: true, index: true },
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
    created_at: { type: Date, default: Date.now },
  },
  { collection: "push_subscriptions" },
);

export type PushSubscriptionDoc = InferSchemaType<typeof pushSubscriptionSchema>;
export const PushSubscription = model("PushSubscription", pushSubscriptionSchema);
