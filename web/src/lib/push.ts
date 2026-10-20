import { getJson, HttpError, sendJson } from "./http";

export type PhoneAlerts = "unsupported" | "install-first" | "blocked" | "off" | "on";

const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent);
const installed = (): boolean => window.matchMedia("(display-mode: standalone)").matches;

const supported = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function phoneAlertState(): Promise<PhoneAlerts> {
  // Safari on iPhone only offers alerts to an app opened from the Home Screen.
  if (!supported()) return isIos() && !installed() ? "install-first" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await subscription()) ? "on" : "off";
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob((base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const save = (sub: PushSubscription): Promise<unknown> => sendJson("/api/me/push", "PUT", sub.toJSON());

// Must run from a tap: browsers only ask for permission in answer to one.
export async function turnOnPhoneAlerts(): Promise<PhoneAlerts> {
  const { publicKey } = await getJson<{ publicKey: string | null }>("/api/me/push");
  if (!publicKey) throw new HttpError(503, "Phone alerts aren't set up on the server yet. Ask the owner.");
  if ((await Notification.requestPermission()) !== "granted") return "blocked";
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await save(sub);
  return "on";
}

export async function turnOffPhoneAlerts(): Promise<PhoneAlerts> {
  const sub = await subscription();
  if (sub) {
    await sendJson("/api/me/push", "DELETE", { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
  return "off";
}

// On each sign-in: a phone that already has alerts on now gets them for whoever is signed in.
export async function relinkPhoneAlerts(): Promise<void> {
  if (!supported() || Notification.permission !== "granted") return;
  const sub = await subscription();
  if (sub) await save(sub);
}

export const currentPushEndpoint = async (): Promise<string | null> =>
  supported() ? ((await subscription())?.endpoint ?? null) : null;
