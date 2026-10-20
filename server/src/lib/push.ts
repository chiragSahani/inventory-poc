import webpush from "web-push";

import { config } from "./env.js";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** The app page a tap opens. */
  url: string;
  /** A newer alert with the same tag replaces the older one on the phone. */
  tag: string;
}

const enabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY && config.VAPID_SUBJECT);
if (enabled) webpush.setVapidDetails(config.VAPID_SUBJECT!, config.VAPID_PUBLIC_KEY!, config.VAPID_PRIVATE_KEY!);

export const pushEnabled = (): boolean => enabled;
export const vapidPublicKey = (): string | null => (enabled ? config.VAPID_PUBLIC_KEY! : null);

// "gone" means the browser dropped this subscription (app removed, permission revoked): delete it.
export async function sendPush(to: PushTarget, message: PushMessage): Promise<"sent" | "gone"> {
  try {
    await webpush.sendNotification(
      { endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } },
      JSON.stringify(message),
      { TTL: 24 * 60 * 60, urgency: "high", topic: message.tag.slice(0, 32).replace(/[^A-Za-z0-9_-]/g, "-") },
    );
    return "sent";
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    throw err;
  }
}
