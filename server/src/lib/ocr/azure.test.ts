import { describe, expect, it, vi } from "vitest";

vi.mock("../env.js", () => ({
  config: {
    AZURE_DI_ENDPOINT: "https://di.example.com/",
    AZURE_DI_KEY: "k",
    DOCLING_TIMEOUT_SECONDS: 5,
  },
}));

import { azureToMarkdown, tableToPipes } from "./azure.js";

const pdf = {
  data: Buffer.from("%PDF"),
  type: "application/pdf",
  name: "a.pdf",
};

// The first call starts the job; every later call is a poll that answers with the next reply in turn.
function service(
  start: Response,
  ...polls: unknown[]
): { fetcher: typeof fetch; urls: string[] } {
  const urls: string[] = [];
  const fetcher = (async (url: string) => {
    urls.push(url);
    if (urls.length === 1) return start;
    return new Response(
      JSON.stringify(polls[Math.min(urls.length - 2, polls.length - 1)]),
    );
  }) as unknown as typeof fetch;
  return { fetcher, urls };
}
const accepted = (): Response =>
  new Response(null, {
    status: 202,
    headers: { "Operation-Location": "https://di.example.com/results/1" },
  });

describe("tableToPipes", () => {
  it("should merge two header rows into one, so a spanning IGST header names both columns under it", () => {
    const md = tableToPipes({
      rowCount: 3,
      columnCount: 3,
      cells: [
        {
          kind: "columnHeader",
          rowIndex: 0,
          columnIndex: 0,
          rowSpan: 2,
          content: "Description",
        },
        {
          kind: "columnHeader",
          rowIndex: 0,
          columnIndex: 1,
          columnSpan: 2,
          content: "IGST",
        },
        { kind: "columnHeader", rowIndex: 1, columnIndex: 1, content: "Rate" },
        {
          kind: "columnHeader",
          rowIndex: 1,
          columnIndex: 2,
          content: "Amount",
        },
        { rowIndex: 2, columnIndex: 0, content: "Fan | belt\nheavy" },
        { rowIndex: 2, columnIndex: 1, content: "18%" },
        { rowIndex: 2, columnIndex: 2, content: "36.00" },
      ],
    });
    expect(md).toBe(
      "| Description | IGST Rate | IGST Amount |\n| --- | --- | --- |\n| Fan / belt heavy | 18% | 36.00 |",
    );
  });

  it("should take the first row as the header when none is marked", () => {
    const md = tableToPipes({
      rowCount: 2,
      columnCount: 1,
      cells: [
        { rowIndex: 0, columnIndex: 0, content: "Item" },
        { rowIndex: 1, columnIndex: 0, content: "Gasket" },
      ],
    });
    expect(md).toBe("| Item |\n| --- |\n| Gasket |");
  });
});

describe("azureToMarkdown", () => {
  it("should wait for the result and return the text with each table as a pipe table", async () => {
    const table = {
      rowCount: 2,
      columnCount: 2,
      cells: [
        { kind: "columnHeader", rowIndex: 0, columnIndex: 0, content: "Item" },
        { kind: "columnHeader", rowIndex: 0, columnIndex: 1, content: "Qty" },
        { rowIndex: 1, columnIndex: 0, content: "Gasket" },
        { rowIndex: 1, columnIndex: 1, content: "2" },
      ],
    };
    const { fetcher, urls } = service(
      accepted(),
      { status: "running" },
      {
        status: "succeeded",
        analyzeResult: { content: "GSTIN 27AABCA1234F1Z5", tables: [table] },
      },
    );
    const text = await azureToMarkdown(pdf, fetcher, 0);
    expect(text).toBe(
      "GSTIN 27AABCA1234F1Z5\n\n| Item | Qty |\n| --- | --- |\n| Gasket | 2 |",
    );
    expect(urls[0]).toBe(
      "https://di.example.com/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30",
    );
    expect(urls.slice(1)).toEqual([
      "https://di.example.com/results/1",
      "https://di.example.com/results/1",
    ]);
  });

  it("should fail clearly when the service refuses, fails the job, or sends nothing", async () => {
    await expect(
      azureToMarkdown(
        pdf,
        service(new Response("{}", { status: 401 })).fetcher,
        0,
      ),
    ).rejects.toThrow("answered 401");
    await expect(
      azureToMarkdown(
        pdf,
        service(accepted(), {
          status: "failed",
          error: { message: "Bad file." },
        }).fetcher,
        0,
      ),
    ).rejects.toThrow("Bad file.");
    await expect(
      azureToMarkdown(
        pdf,
        service(accepted(), { status: "succeeded", analyzeResult: {} }).fetcher,
        0,
      ),
    ).rejects.toThrow("no text");
  });
});
