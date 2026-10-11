import { config } from "../env.js";

interface Cell {
  kind?: string;
  rowIndex: number;
  columnIndex: number;
  rowSpan?: number;
  columnSpan?: number;
  content: string;
}

interface Table {
  rowCount: number;
  columnCount: number;
  cells: Cell[];
}

interface AzureReply {
  status: string;
  error?: { message?: string };
  analyzeResult?: { content?: string; tables?: Table[] };
}

const API_VERSION = "2024-11-30";

const clean = (text: string): string =>
  text.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const pipeRow = (cells: string[]): string => `| ${cells.join(" | ")} |`;

/**
 * One table as a pipe table for the line reader. Header rows are merged into one, and a header spanning
 * several columns names each of them, so "IGST" over "Rate" and "Amount" becomes "IGST Rate" and "IGST Amount".
 */
export function tableToPipes(table: Table): string {
  const grid = Array.from({ length: table.rowCount }, () =>
    Array<string>(table.columnCount).fill(""),
  );
  const headerRows = new Set(
    table.cells.filter((c) => c.kind === "columnHeader").map((c) => c.rowIndex),
  );
  for (const c of table.cells) {
    const span = headerRows.has(c.rowIndex) ? (c.columnSpan ?? 1) : 1;
    for (let i = 0; i < span; i++)
      grid[c.rowIndex][c.columnIndex + i] = clean(c.content);
  }
  const heads =
    headerRows.size > 0 ? [...headerRows].sort((a, b) => a - b) : [0];
  const header = grid[0].map((_, col) =>
    heads
      .map((r) => grid[r][col])
      .filter(Boolean)
      .join(" "),
  );
  const body = grid.filter((_, r) => !heads.includes(r));
  return [
    pipeRow(header),
    pipeRow(header.map(() => "---")),
    ...body.map(pipeRow),
  ].join("\n");
}

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => setTimeout(done, ms));

/** Sends a PDF or photo to Azure Document Intelligence (layout model), waits for it, and returns the text and tables as markdown. */
export async function azureToMarkdown(
  file: { data: Buffer; type: string; name: string },
  fetcher: typeof fetch = fetch,
  pollMs = 1000,
): Promise<string> {
  const base = (config.AZURE_DI_ENDPOINT as string).replace(/\/$/, "");
  const key = { "Ocp-Apim-Subscription-Key": config.AZURE_DI_KEY as string };
  const deadline = Date.now() + config.DOCLING_TIMEOUT_SECONDS * 1000;
  const start = await fetcher(
    `${base}/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=${API_VERSION}`,
    {
      method: "POST",
      headers: { ...key, "Content-Type": "application/json" },
      body: JSON.stringify({ base64Source: file.data.toString("base64") }),
      signal: AbortSignal.timeout(config.DOCLING_TIMEOUT_SECONDS * 1000),
    },
  );
  if (start.status !== 202)
    throw new Error(`The reader answered ${start.status}.`);
  const resultUrl = start.headers.get("operation-location");
  if (!resultUrl) throw new Error("The reader gave no address for the result.");

  while (Date.now() < deadline) {
    await sleep(pollMs);
    const res = await fetcher(resultUrl, {
      headers: key,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`The reader answered ${res.status}.`);
    const reply = (await res.json()) as AzureReply;
    if (reply.status === "failed")
      throw new Error(
        reply.error?.message ?? "The reader couldn't read the file.",
      );
    if (reply.status !== "succeeded") continue;
    const result = reply.analyzeResult ?? {};
    const text = [
      result.content ?? "",
      ...(result.tables ?? []).map(tableToPipes),
    ]
      .filter(Boolean)
      .join("\n\n")
      .trim();
    if (!text) throw new Error("The reader sent back no text.");
    return text;
  }
  throw new Error("The reader took too long.");
}
