import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { HttpError, fetchBlob, getJson, sendForm, sendJson } from "./http";
import type { Role } from "./auth";
import type { Department } from "./departments";

export type Criticality = "Vital" | "Essential" | "Desirable";
export type Tracking = "bulk" | "serial";
export type GstRate = 0 | 5 | 12 | 18 | 28;
export type Unit = "pcs" | "set" | "litre" | "metre" | "kg";

export interface Part {
  sku: string;
  name: string;
  partNo?: string | null;
  category?: string | null;
  department?: Department | null;
  machine?: string | null;
  supplierIds?: string[];
  rack?: string | null;
  minStock?: number | null;
  leadDays?: number | null;
  lifeDays?: number | null;
  criticality?: Criticality | null;
  tracking?: Tracking | null;
  price?: number | null;
  printedAt?: string | null;
  brand?: string | null;
  description?: string | null;
  subCategory?: string | null;
  compatible?: string[] | null;
  hsn?: string | null;
  gstRate?: GstRate | null;
  unit?: Unit | null;
  packSize?: number | null;
  maxStock?: number | null;
  bin?: string | null;
  supplierId?: string | null;
  supplierPartNo?: string | null;
  moq?: number | null;
  imageIds?: string[] | null;
  onHand: number;
}

export type PartFilter = "all" | "unprinted" | "low" | "out";
export type PartSort = "name" | "code" | "category" | "onHand" | "stock" | "label";

export const FILTERS: readonly PartFilter[] = ["all", "unprinted", "low", "out"];
export const SORTS: readonly PartSort[] = ["name", "code", "category", "onHand", "stock", "label"];

export interface PartsPage {
  items: Part[];
  total: number;
  page: number;
  limit: number;
  counts: Record<PartFilter, number>;
  categories: string[];
}

export interface PartsParams {
  q: string;
  filter: PartFilter;
  category: string;
  department: string;
  /** A vendor id: only the parts that vendor supplies. */
  vendor: string;
  sort: PartSort;
  dir: "asc" | "desc";
  page: number;
}

/** A part with no reorder level counts as 0: it is only low once it is out. */
export const reorderAt = (part: Pick<Part, "minStock">): number => part.minStock ?? 0;

export type PartFields = Partial<Omit<Part, "sku" | "onHand" | "printedAt">>;
export type CreatePartBody = PartFields & { name: string; openingStock?: number; sku?: string };
export type UpdatePartBody = { [K in keyof PartFields]?: PartFields[K] | null };

export const PAGE_SIZE = 25;

// admin and manager add, edit and import; store prints labels only.
export const canManage = (role: Role): boolean => role === "admin" || role === "manager";
export const canPrint = (role: Role): boolean => role === "admin" || role === "manager" || role === "store";

export const DEFAULT_PARAMS: PartsParams = { q: "", filter: "all", category: "", department: "", vendor: "", sort: "name", dir: "asc", page: 1 };

function listPath(params: PartsParams, limit: number): string {
  const search = new URLSearchParams({ page: String(params.page), limit: String(limit) });
  if (params.q) search.set("q", params.q);
  if (params.filter !== "all") search.set("filter", params.filter);
  if (params.category) search.set("category", params.category);
  if (params.department) search.set("department", params.department);
  if (params.vendor) search.set("vendor", params.vendor);
  search.set("sort", params.sort);
  search.set("dir", params.dir);
  return `/api/parts?${search}`;
}

export function partsListOptions(params: PartsParams, limit = PAGE_SIZE) {
  return queryOptions({
    queryKey: ["parts", "list", params, limit],
    queryFn: () => getJson<PartsPage>(listPath(params, limit)),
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

export const nextCodeOptions = () =>
  queryOptions({
    queryKey: ["parts", "next-code"],
    queryFn: () => getJson<{ code: string }>("/api/parts/next-code"),
    staleTime: 0,
  });

export async function deletePart(sku: string): Promise<void> {
  await sendJson<{ deleted: boolean }>(`/api/parts/${encodeURIComponent(sku)}`, "DELETE", undefined);
}

/** True when a part already uses this code. Asks the server, which matches codes without regard to case. */
export async function codeTaken(code: string): Promise<boolean> {
  try {
    const found = await getJson<{ sku: string }>(`/api/parts/by-code/${encodeURIComponent(code)}`);
    return found.sku.toLowerCase() === code.toLowerCase();
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return false;
    throw err;
  }
}

const BATCH = 100;

/** Loads every page of a list, for printing: 100 parts at a time. */
export async function fetchAllParts(params: PartsParams): Promise<Part[]> {
  const all: Part[] = [];
  for (let page = 1; ; page++) {
    const res = await getJson<PartsPage>(listPath({ ...params, page }, BATCH));
    all.push(...res.items);
    if (all.length >= res.total || res.items.length === 0) return all;
  }
}

export async function fetchPartsByCodes(codes: string[]): Promise<Part[]> {
  const found: Part[] = [];
  for (let i = 0; i < codes.length; i += BATCH) {
    const ids = codes.slice(i, i + BATCH).map(encodeURIComponent).join(",");
    found.push(...(await getJson<PartsPage>(`/api/parts?limit=${BATCH}&ids=${ids}`)).items);
  }
  return found;
}

export const uploadPartImage = (file: Blob, name: string): Promise<{ id: string }> => {
  const form = new FormData();
  form.set("file", file, name);
  return sendForm<{ id: string }>("/api/parts/images", form);
};

export const fetchPartImage = (id: string): Promise<Blob> => fetchBlob(`/api/parts/images/${encodeURIComponent(id)}`);
