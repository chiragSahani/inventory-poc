import { PushSubscription } from "../models/PushSubscription.js";
import type { PushTarget } from "../lib/push.js";

export async function saveSubscription(userId: string, target: PushTarget): Promise<void> {
  await PushSubscription.updateOne(
    { endpoint: target.endpoint },
    { $set: { user_id: userId, p256dh: target.p256dh, auth: target.auth }, $setOnInsert: { created_at: new Date() } },
    { upsert: true },
  );
}

export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  await PushSubscription.deleteOne({ endpoint, user_id: userId });
}

export async function removeEndpoint(endpoint: string): Promise<void> {
  await PushSubscription.deleteOne({ endpoint });
}

export async function subscriptionsOf(userIds: string[]): Promise<PushTarget[]> {
  if (userIds.length === 0) return [];
  return PushSubscription.find({ user_id: { $in: userIds } }, { _id: 0, endpoint: 1, p256dh: 1, auth: 1 }).lean<PushTarget[]>();
}
