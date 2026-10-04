import { isPrimaryReady } from "../lib/db.js";

const READY_TIMEOUT_MS = 2000;

export function checkReady(): Promise<boolean> {
  return isPrimaryReady(READY_TIMEOUT_MS);
}
