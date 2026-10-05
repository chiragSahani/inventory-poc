import { api } from "./auth";

export const NETWORK_MESSAGE = "Can't reach the server. Check your connection and try again.";
const FALLBACK_MESSAGE = "Something went wrong. Please try again.";

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

// Contract: errors are { error: string }. A { error: { message } } shape is read too, so a
// backend that wraps its errors still shows its own words.
async function failure(res: Response): Promise<HttpError> {
  let message = FALLBACK_MESSAGE;
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === "string") message = body.error;
    else if (body.error && typeof body.error === "object" && "message" in body.error) {
      message = String((body.error as { message: unknown }).message);
    }
  } catch {
    // Not JSON: keep the fallback.
  }
  return new HttpError(res.status, message);
}

// The backend wraps replies as { success, data, error, meta }. Lists come back as data: [] plus
// meta { page, limit, total }, which is reshaped to { items, page, limit, total }. Bare JSON passes through.
async function readBody<T>(res: Response): Promise<T> {
  const body = (await res.json()) as unknown;
  if (!body || typeof body !== "object" || typeof (body as { success?: unknown }).success !== "boolean") {
    return body as T;
  }
  const { data, meta } = body as { data: unknown; meta: Record<string, unknown> | null };
  return (Array.isArray(data) ? { items: data, ...meta } : data) as T;
}

async function request(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await api(path, init);
  } catch {
    throw new HttpError(0, NETWORK_MESSAGE);
  }
  if (!res.ok) throw await failure(res);
  return res;
}

export async function getJson<T>(path: string): Promise<T> {
  return readBody<T>(await request(path, {}));
}

export async function sendJson<T>(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const res = await request(path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return readBody<T>(res);
}

export async function sendForm<T>(path: string, form: FormData): Promise<T> {
  return readBody<T>(await request(path, { method: "POST", body: form }));
}

export async function fetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  return (await request(path, init)).blob();
}

export type PdfTab = Window | null;

// Open the tab inside the click (popup blockers allow it), then fill it once the PDF has loaded.
// The fetch carries the bearer token, so the PDF can't be a plain link.
export const openPdfTab = (): PdfTab => window.open("", "_blank");

export async function showPdf(tab: PdfTab, load: () => Promise<Blob>): Promise<void> {
  try {
    const url = URL.createObjectURL(await load());
    if (tab) tab.location.href = url;
    else window.open(url, "_blank");
  } catch (err) {
    tab?.close();
    throw err;
  }
}
