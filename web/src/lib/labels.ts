import { fetchBlob } from "./http";

export type LabelSize = "thermal" | "a4";
export type LabelChoice = "unprinted" | "selected" | "all";

export interface LabelRequest {
  skus?: string[];
  filter?: "unprinted" | "all";
  size: LabelSize;
  markPrinted: boolean;
}

export function labelRequest(choice: LabelChoice, size: LabelSize, skus: string[]): LabelRequest {
  if (choice === "selected") return { skus, size, markPrinted: true };
  return { filter: choice, size, markPrinted: true };
}

export const fetchLabels = (body: LabelRequest): Promise<Blob> =>
  fetchBlob("/api/labels", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
