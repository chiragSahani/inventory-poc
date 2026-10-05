import { AsyncLocalStorage } from "node:async_hooks";

export interface ClientInfo {
  userAgent: string;
  ip: string;
}

interface RequestContext {
  requestId: string;
  client?: ClientInfo;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(requestId: string, fn: () => T): T {
  return storage.run({ requestId }, fn);
}

export function getRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

/** Called once per request, so a session can remember the browser and address it started from. */
export function setClientInfo(client: ClientInfo): void {
  const store = storage.getStore();
  if (store) store.client = client;
}

export function getClientInfo(): ClientInfo | undefined {
  return storage.getStore()?.client;
}
