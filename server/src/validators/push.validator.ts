import { z } from "zod";

// The server posts to whatever endpoint is saved, so only the browsers' own push services are accepted:
// Chrome, Edge and Samsung on Android (Google), Safari on iPhone and Mac (Apple), Firefox (Mozilla), Edge on Windows.
const EXACT_HOSTS = new Set(["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com"]);
const HOST_SUFFIXES = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];

export function isPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return false;
  return EXACT_HOSTS.has(url.hostname) || HOST_SUFFIXES.some((s) => url.hostname.endsWith(s));
}

const endpointSchema = z
  .string()
  .max(1000)
  .refine(isPushEndpoint, { message: "This browser's notification address isn't supported." });

const keySchema = z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+=*$/, "Enter a valid key.");

export const pushSubscribeSchema = z.strictObject({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: keySchema, auth: keySchema }),
});

export const pushUnsubscribeSchema = z.strictObject({ endpoint: z.string().min(1).max(1000) });
