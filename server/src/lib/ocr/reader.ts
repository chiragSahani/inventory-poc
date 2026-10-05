import { config } from "../env.js";
import { doclingToMarkdown } from "./docling.js";
import { mistralToMarkdown } from "./mistral.js";

type Provider = "docling" | "mistral";

/** Which reader is in use: the one named, or else whichever has its settings. None means lines are added by hand. */
export function readerProvider(): Provider | null {
  if (config.OCR_PROVIDER === "docling") return config.DOCLING_URL ? "docling" : null;
  if (config.OCR_PROVIDER === "mistral") return config.MISTRAL_API_KEY ? "mistral" : null;
  if (config.DOCLING_URL) return "docling";
  return config.MISTRAL_API_KEY ? "mistral" : null;
}

export const readerConfigured = (): boolean => readerProvider() !== null;

export function fileToMarkdown(file: { data: Buffer; type: string; name: string }): Promise<string> {
  return readerProvider() === "mistral" ? mistralToMarkdown(file) : doclingToMarkdown(file);
}
