import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getJson } from "./http";
import type { List } from "./dashboard";

export type Tab = "pending" | "approved" | "declined" | "all";
export type Sort = "oldest" | "newest" | "mechanic" | "part";

export interface RequestRow {
  id: string;
  sku: string;
  partName: string;
  /** Holds the customer's name for stock out. */
  mechanic: string;
  /** Stock out: who the parts go to. */
  customer?: { id: string; name: string };
  /** Stock in: who the parts come from. */
  vendor?: { id: string; name: string };
  /** "receive" is a delivery waiting to be added to stock. */
  kind: "issue" | "receive";
  ref?: string;
  qty: number;
  createdAt: string;
  approvedBy: ("manager" | "admin")[];
  status: "pending" | "approved" | "declined";
  onHand: number;
  reorderAt: number | null;
  onOrder: boolean;
  requestedById: string;
  requestedByRole: "store" | "manager" | "admin";
  handledBy?: string;
  handledById?: string;
  handledAt?: string;
  reason?: string;
}

export interface RequestsPage extends List<RequestRow> {
  totals: Record<Tab, number>;
  mechanics: string[];
}

export interface RequestsParams {
  status: Tab;
  q: string;
  mechanic: string;
  sort: Sort;
  page: number;
}

export const REQUESTS_KEY = ["requests"] as const;
export const PAGE_SIZE = 25;
export const POLL_MS = 15_000;
export const TABS: Tab[] = ["pending", "approved", "declined", "all"];
export const SORTS: { value: Sort; label: string }[] = [
  { value: "oldest", label: "Oldest first" },
  { value: "newest", label: "Newest first" },
  { value: "mechanic", label: "Customer" },
  { value: "part", label: "Part" },
];

export const isReceive = (r: RequestRow): boolean => r.kind === "receive";

// The customer for stock out, the vendor for stock in. Empty when an older request never recorded one.
export const partyName = (r: RequestRow): string => (isReceive(r) ? (r.vendor?.name ?? "") : (r.customer?.name ?? r.mechanic));

// "Brake pad for Rahul" going out, "Brake pad from Lohia" coming in.
export function partLabel(r: RequestRow): string {
  const who = partyName(r);
  if (!who) return r.partName;
  return `${r.partName} ${isReceive(r) ? "from" : "for"} ${who}`;
}

// What a request needs against what is on the shelf right now.
export type Availability = "enough" | "partial" | "none";

export function availability(onHand: number, qty: number): Availability {
  if (onHand <= 0) return "none";
  return onHand >= qty ? "enough" : "partial";
}

function path(p: RequestsParams): string {
  const query = new URLSearchParams({ status: p.status, sort: p.sort, page: String(p.page), limit: String(PAGE_SIZE) });
  if (p.q) query.set("q", p.q);
  if (p.mechanic) query.set("mechanic", p.mechanic);
  return `/api/requests?${query}`;
}

// Refetches on window focus and every 15 seconds. TanStack Query pauses the interval while the tab is
// hidden, and the old rows stay on screen during a refetch so the table does not jump.
export const requestsOptions = (params: RequestsParams) =>
  queryOptions({
    queryKey: [...REQUESTS_KEY, "list", params],
    queryFn: () => getJson<RequestsPage>(path(params)),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
    staleTime: 0,
  });
