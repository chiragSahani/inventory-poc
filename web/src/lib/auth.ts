import { useSyncExternalStore } from "react";
import { queryClient } from "./queryClient";

export type Role = "admin" | "manager" | "store" | "mechanic" | "supplier";

export interface User {
  id: string;
  name: string;
  role: Role;
}

export interface Session {
  accessToken: string;
  user: User;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
}

export type AuthState = { status: "checking" } | { status: "signedOut" } | { status: "signedIn"; user: User };

// The access token lives only in this module. The refresh token is an httpOnly cookie.
let accessToken: string | null = null;
let state: AuthState = { status: "checking" };
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function setState(next: AuthState): void {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, () => state);
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function sessionFromResponse(body: unknown): Session {
  const envelope = body as Partial<ApiEnvelope<unknown>>;
  const data = envelope.data as Partial<Session> | null | undefined;
  if (
    envelope.success !== true ||
    !data ||
    typeof data.accessToken !== "string" ||
    !data.user ||
    typeof data.user.id !== "string" ||
    typeof data.user.name !== "string" ||
    typeof data.user.role !== "string"
  ) {
    throw new Error("Invalid session response");
  }
  return data as Session;
}

export function startSession(session: Session): void {
  accessToken = session.accessToken;
  setState({ status: "signedIn", user: session.user });
}

export function endSession(): void {
  accessToken = null;
  // The next person on a shared device must not see the last user's cached data, money included.
  queryClient.clear();
  setState({ status: "signedOut" });
}

export function resetAuth(): void {
  accessToken = null;
  refreshing = null;
  state = { status: "checking" };
}

// Admins and managers land on the dashboard; everyone else starts at the scanner.
export function homeFor(): string {
  const manages = state.status === "signedIn" && (state.user.role === "admin" || state.user.role === "manager");
  return manages ? "/dashboard" : "/scan";
}

// Only the Owner sees prices, costs and totals; the server leaves them out for everyone else.
export function canSeeMoney(): boolean {
  return state.status === "signedIn" && state.user.role === "admin";
}

// Concurrent 401s share one refresh request.
export function refresh(): Promise<boolean> {
  refreshing ??= fetch("/api/auth/refresh", { method: "POST", credentials: "include" })
    .then(async (res) => {
      if (!res.ok) throw new Error("refresh failed");
      startSession(sessionFromResponse(await res.json()));
      return true;
    })
    .catch(() => {
      endSession();
      return false;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(path, { ...init, headers, credentials: "include" });
}

// On a 401: refresh once and retry once. If either fails, the user is signed out.
export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await send(path, init);
  if (res.status !== 401) return res;
  if (!(await refresh())) return res;
  const retry = await send(path, init);
  if (retry.status === 401) endSession();
  return retry;
}

// A shared store phone must stop getting this person's alerts once they sign out.
async function forgetThisPhone(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
  if (!sub) return;
  await api("/api/me/push", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
}

export async function signOut(): Promise<void> {
  try {
    await forgetThisPhone();
  } catch {
    // The server drops it on its own the first time an alert can't be delivered.
  }
  try {
    await send("/api/auth/logout", { method: "POST" });
  } catch {
    // Signing out locally still matters when the server can't be reached.
  }
  endSession();
}
