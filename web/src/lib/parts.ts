import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchBlob, getJson, sendJson } from "./http";
import type { Role } from "./auth";

export type Criticality = "Vital" | "Essential" | "Desirable";
export type Tracking = "bulk" | "serial";

export interface Part {
  sku: string;
  name: string;
  partNo?: string | null;
  category?: string | null;
  machine?: string | null;
  rack?: string | null;
  minStock?: number | null;
  leadDays?: number | null;
  lifeDays?: number | null;
  criticality?: Criticality | null;
  tracking?: Tracking | null;
  price?: number | null;
  printedAt?: string | null;
  onHand: number;
}

export interface PartsPage {
  items: Part[];
  total: number;
  page: number;
  limit: number;
}

export interface PartsQuery {
  q: string;
  notPrinted: boolean;
  page: number;
  limit: number;
}

export type PartFields = Partial<Omit<Part, "sku" | "onHand" | "printedAt">>;
export type CreatePartBody = PartFields & { name: string; openingStock?: number; sku?: string };
export type UpdatePartBody = { [K in keyof PartFields]?: PartFields[K] | null };

export const PAGE_SIZE = 25;

// admin and manager add, edit and import; store prints labels only.
export const canManage = (role: Role): boolean => role === "admin" || role === "manager";
export const canPrint = (role: Role): boolean => role === "admin" || role === "manager" || role === "store";

function listPath({ q, notPrinted, page, limit }: PartsQuery): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (notPrinted) params.set("printed", "false");
  params.set("page", String(page));
  params.set("limit", String(limit));
  return `/api/parts?${params}`;
}

export function partsListOptions(query: PartsQuery) {
  return queryOptions({
    queryKey: ["parts", "list", query],
    queryFn: () => getJson<PartsPage>(listPath(query)),
    placeholderData: keepPreviousData,
  });
}

export const partOptions = (sku: string) =>
  queryOptions({
    queryKey: ["parts", "one", sku],
    queryFn: () => getJson<Part>(`/api/parts/${encodeURIComponent(sku)}`),
  });

export const createPart = (body: CreatePartBody): Promise<Part> => sendJson<Part>("/api/parts", "POST", body);

export const updatePart = (sku: string, body: UpdatePartBody): Promise<Part> =>
  sendJson<Part>(`/api/parts/${encodeURIComponent(sku)}`, "PATCH", body);

export const fetchQr = (sku: string): Promise<Blob> =>
  fetchBlob(`/api/parts/${encodeURIComponent(sku)}/qr.svg`);

export const fetchLabel = (sku: string): Promise<Blob> =>
  fetchBlob(`/api/parts/${encodeURIComponent(sku)}/label.pdf?size=thermal`);
