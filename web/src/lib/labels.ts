import { sendJson } from "./http";
import { DEFAULT_PARAMS, fetchAllParts, type Part } from "./parts";

const BATCH = 500;

/** Every part whose label has not been printed, whatever the list on screen shows. */
export const fetchUnprinted = (): Promise<Part[]> => fetchAllParts({ ...DEFAULT_PARAMS, filter: "unprinted" });

/** Called only after the person says the labels came out right. */
export async function markPrinted(codes: string[]): Promise<void> {
  for (let i = 0; i < codes.length; i += BATCH) {
    await sendJson<{ marked: number }>("/api/labels/printed", "POST", { partIds: codes.slice(i, i + BATCH) });
  }
}
