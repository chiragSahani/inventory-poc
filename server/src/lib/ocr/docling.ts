import { config } from "../env.js";

interface DoclingReply {
  document?: { md_content?: string | null };
  md_content?: string | null;
  status?: string;
}

/** Sends a PDF or photo to the Docling server and returns the text it made, as markdown. */
export async function doclingToMarkdown(file: { data: Buffer; type: string; name: string }, fetcher: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  form.set("files", new Blob([new Uint8Array(file.data)], { type: file.type }), file.name);
  form.set("to_formats", "md");
  form.set("do_ocr", "true");
  form.set("do_table_structure", "true");
  form.set("image_export_mode", "placeholder");
  const res = await fetcher(`${(config.DOCLING_URL as string).replace(/\/$/, "")}/v1/convert/file`, {
    method: "POST",
    body: form,
    headers: config.DOCLING_API_KEY ? { "X-Api-Key": config.DOCLING_API_KEY } : undefined,
    signal: AbortSignal.timeout(config.DOCLING_TIMEOUT_SECONDS * 1000),
  });
  if (!res.ok) throw new Error(`The reader answered ${res.status}.`);
  const body = (await res.json()) as DoclingReply;
  const text = body.document?.md_content ?? body.md_content;
  if (!text) throw new Error("The reader sent back no text.");
  return text;
}
