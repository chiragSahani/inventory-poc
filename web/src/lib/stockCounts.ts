import { queryOptions } from "@tanstack/react-query";
import { HttpError, fetchBlob, getJson, sendJson } from "./http";

export type CountStatus = "open" | "review" | "approved" | "cancelled";
export type ScopeType = "location" | "category" | "abc" | "random";

export interface CountRow {
  id: string;
  name: string;
  scope: { type: ScopeType; value?: string };
  status: CountStatus;
  createdAt: string;
  approvedAt?: string;
  lineCount: number;
  countedCount: number;
  accuracyPct: number | null;
  varianceNet?: number;
  varianceGross?: number;
}

export interface CountLine {
  sku: string;
  name: string;
  rack?: string;
  bin?: string;
  counted: number | null;
  countedAt?: string;
  /** Only once the part is counted: the count is blind until then. */
  expected?: number;
  variance?: number;
  valueDelta?: number;
}

export interface CountDetail extends CountRow {
  lines: CountLine[];
}

export interface DueClass {
  abc: "A" | "B" | "C";
  cadenceDays: number;
  lastCountAt: string | null;
  due: boolean;
}

export interface CountList {
  items: CountRow[];
  due: DueClass[];
}

export interface CountSummary {
  lastCountAt: string | null;
  accuracyPct: number | null;
  open: number;
}

export const COUNTS_KEY = ["stock-counts"] as const;

export const STATUS_LABEL: Record<CountStatus, string> = { open: "Counting", review: "In review", approved: "Approved", cancelled: "Cancelled" };
export const SCOPE_LABEL: Record<ScopeType, string> = { location: "A location", category: "A category", abc: "An ABC class", random: "Random 20 parts" };

export const countsOptions = () => queryOptions({ queryKey: [...COUNTS_KEY, "list"], queryFn: () => getJson<CountList>("/api/stock-counts") });
export const countOptions = (id: string) => queryOptions({ queryKey: [...COUNTS_KEY, "one", id], queryFn: () => getJson<CountDetail>(`/api/stock-counts/${encodeURIComponent(id)}`) });
export const countSummaryOptions = () => queryOptions({ queryKey: [...COUNTS_KEY, "summary"], queryFn: () => getJson<CountSummary>("/api/stock-counts/summary") });

const path = (id: string, rest = ""): string => `/api/stock-counts/${encodeURIComponent(id)}${rest}`;

export const createCount = (body: CreateBody & { name?: string }): Promise<CountRow> => sendJson("/api/stock-counts", "POST", body);
export const finishCount = (id: string): Promise<CountDetail> => sendJson(path(id, "/finish"), "POST", {});
export const reopenCount = (id: string): Promise<CountDetail> => sendJson(path(id, "/reopen"), "POST", {});
export const cancelCount = (id: string): Promise<CountDetail> => sendJson(path(id, "/cancel"), "POST", {});
export const approveCount = (id: string): Promise<CountDetail> => sendJson(path(id, "/approve"), "POST", {});
export const fetchCountCsv = (id: string): Promise<Blob> => fetchBlob(path(id, "/export.csv"));

export const saveLine = (id: string, sku: string, counted: number): Promise<CountLine> =>
  sendJson(path(id, `/lines/${encodeURIComponent(sku)}`), "PUT", { counted });

/** Cadence in words: "every month", "every 3 months", "twice a year". */
export const CADENCE_WORDS: Record<DueClass["abc"], string> = { A: "every month", B: "every 3 months", C: "twice a year" };

export function variancePhrase(v: number): string {
  if (v === 0) return "Matches";
  return v < 0 ? `Short by ${-v}` : `Over by ${v}`;
}

// Work done with no connection waits in this browser and is sent when it is back: counted lines first,
// then starting, finishing and approving, in the order they were done.
export interface Waiting {
  countId: string;
  sku: string;
  counted: number;
}
export type CreateBody = { scope: { type: ScopeType; value?: string } };
export type Action = { key: string; label: string } & ({ kind: "create"; body: CreateBody } | { kind: "finish" | "approve"; countId: string });
type WithoutKey<T> = T extends unknown ? Omit<T, "key"> : never;
export type NewAction = WithoutKey<Action>;
export interface Flushed {
  sent: number;
  failed: string[];
}

const LINES = "count.waiting";
const ACTIONS = "count.actions";
export const QUEUE_EVENT = "count-queue";

function load<T>(key: string): T[] {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}
function store<T>(key: string, items: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Storage is full or blocked; the work is lost only if the person also closes the page.
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

export const loadWaiting = (): Waiting[] => load<Waiting>(LINES);
export const storeWaiting = (items: Waiting[]): void => store(LINES, items);
export const loadActions = (): Action[] => load<Action>(ACTIONS);
export const storeActions = (items: Action[]): void => store(ACTIONS, items);

export const isOfflineError = (e: unknown): boolean => e instanceof HttpError && e.status === 0;

let flushing = false;

/** Sends everything that waited. Stops quietly if the connection drops again; a refusal is dropped and reported. */
export async function flushCountQueue(): Promise<Flushed> {
  const out: Flushed = { sent: 0, failed: [] };
  if (flushing || !navigator.onLine) return out;
  flushing = true;
  try {
    for (const w of loadWaiting()) {
      try {
        await saveLine(w.countId, w.sku, w.counted);
        out.sent += 1;
      } catch (e) {
        if (isOfflineError(e)) return out;
      }
      storeWaiting(loadWaiting().filter((x) => !(x.countId === w.countId && x.sku === w.sku)));
    }
    for (const a of loadActions()) {
      try {
        await (a.kind === "create" ? createCount(a.body) : { finish: finishCount, approve: approveCount }[a.kind](a.countId));
        out.sent += 1;
      } catch (e) {
        if (isOfflineError(e)) return out;
        out.failed.push(`${a.label}: ${e instanceof Error ? e.message : "it could not be saved."}`);
      }
      storeActions(loadActions().filter((x) => x.key !== a.key));
    }
    return out;
  } finally {
    flushing = false;
  }
}

export const flushMessage = (r: Flushed): string => (r.failed.length > 0 ? r.failed.join(" ") : "Back online. What was waiting has been sent.");
