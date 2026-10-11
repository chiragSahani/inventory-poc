import { config } from "../env.js";
import { azureToMarkdown } from "./azure.js";
import { doclingToMarkdown } from "./docling.js";
import { mistralToMarkdown } from "./mistral.js";

type Provider = "docling" | "mistral" | "azure";

/** Which reader is in use: the one named, or else whichever has its settings. None means lines are added by hand. */
export function readerProvider(): Provider | null {
  if (config.OCR_PROVIDER === "docling")
    return config.DOCLING_URL ? "docling" : null;
  if (config.OCR_PROVIDER === "mistral")
    return config.MISTRAL_API_KEY ? "mistral" : null;
  if (config.OCR_PROVIDER === "azure")
    return config.AZURE_DI_ENDPOINT && config.AZURE_DI_KEY ? "azure" : null;
  if (config.DOCLING_URL) return "docling";
  if (config.MISTRAL_API_KEY) return "mistral";
  return config.AZURE_DI_ENDPOINT && config.AZURE_DI_KEY ? "azure" : null;
}

export const readerConfigured = (): boolean => readerProvider() !== null;

const READERS = {
  docling: doclingToMarkdown,
  mistral: mistralToMarkdown,
  azure: azureToMarkdown,
};

export function fileToMarkdown(file: {
  data: Buffer;
  type: string;
  name: string;
}): Promise<string> {
  return READERS[readerProvider() ?? "docling"](file);
}
