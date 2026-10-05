import { config } from "../env.js";

interface MistralReply {
  pages?: { markdown?: string | null }[];
}

const isImage = (type: string): boolean => type.startsWith("image/");

/** Sends a PDF or photo to Mistral OCR and returns the text it made, as markdown (tables included). */
export async function mistralToMarkdown(file: { data: Buffer; type: string; name: string }, fetcher: typeof fetch = fetch): Promise<string> {
  const uri = `data:${file.type};base64,${file.data.toString("base64")}`;
  const document = isImage(file.type) ? { type: "image_url", image_url: uri } : { type: "document_url", document_url: uri };
  const res = await fetcher("https://api.mistral.ai/v1/ocr", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.MISTRAL_API_KEY as string}` },
    body: JSON.stringify({ model: "mistral-ocr-latest", document }),
    signal: AbortSignal.timeout(config.DOCLING_TIMEOUT_SECONDS * 1000),
  });
  if (!res.ok) throw new Error(`The reader answered ${res.status}.`);
  const text = ((await res.json()) as MistralReply).pages?.map((p) => p.markdown ?? "").join("\n\n").trim();
  if (!text) throw new Error("The reader sent back no text.");
  return text;
}
