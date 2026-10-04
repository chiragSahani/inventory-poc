import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { server } from "../../test/server";
import { listOf, part, serveList, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";

const HEADERS = ["Item Name", "Part No", "Category", "Rack", "Qty", "Min stock", "Item Code"];

function sheet(rows: unknown[][], name = "parts.xlsx"): File {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Stock");
  return new File([XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer], name);
}

const ENVELOPE = (data: unknown): Response => HttpResponse.json({ success: true, data, error: null, meta: null });

interface Seen {
  validate: unknown[];
  commit: { rows: { row: number }[]; onExisting: string }[];
  keys: string[];
}

function serveImport(validation: object, commit: object = { added: 2, updated: 1, skipped: 0, newPartIds: ["SP-0008", "SP-0009"] }): Seen {
  const seen: Seen = { validate: [], commit: [], keys: [] };
  server.use(
    http.post("/api/parts/import/validate", async ({ request }) => (seen.validate.push(await request.json()), ENVELOPE(validation))),
    http.post("/api/parts/import/commit", async ({ request }) => {
      seen.commit.push((await request.json()) as Seen["commit"][number]);
      seen.keys.push(request.headers.get("Idempotency-Key") ?? "");
      return ENVELOPE(commit);
    }),
  );
  return seen;
}

async function openImport(): Promise<HTMLElement> {
  serveList(listOf([part()], 1, 1, []));
  signIn("manager");
  renderApp("/parts");
  await userEvent.click(await screen.findByRole("button", { name: "Upload Excel" }));
  return screen.findByRole("dialog", { name: "Upload Excel" });
}

async function upload(dialog: HTMLElement, file: File): Promise<void> {
  const input = dialog.querySelector<HTMLInputElement>("input[type='file']") as HTMLInputElement;
  await userEvent.setup({ applyAccept: false }).upload(input, file);
}

const GOOD = [HEADERS, ["Seal", "S-1", "Seals", "R1", 5, 2, null], ["Pin", "P-1", "Pins", "R2", 9, 3, null], ["Washer", "W-1", null, null, "ten", null, null]];
const ONE_PROBLEM = { ready: 2, existing: 1, problems: [{ row: 4, field: "qty", message: 'Quantity must be a whole number. Found "ten".', fix: "Write a whole number, like 10." }] };

afterEach(() => vi.restoreAllMocks());

describe("import: upload step", () => {
  it("should show four steps with the current one marked, and a real file input", async () => {
    const dialog = await openImport();
    const steps = within(within(dialog).getByRole("list", { name: "Import steps" })).getAllByRole("listitem");
    expect(steps.map((s) => s.textContent)).toEqual(["1Upload", "2Match columns", "3Check", "4Done"]);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
    expect(dialog.querySelector("input[type='file']")).toHaveAttribute("accept", ".xlsx,.xls,.csv");
    expect(within(dialog).getByText(/Drop your Excel sheet here or/)).toBeInTheDocument();
    expect(within(dialog).getByText("Choose file")).toBeInTheDocument();
  });

  it("should say plainly when the file cannot be read", async () => {
    const dialog = await openImport();
    await upload(dialog, new File(["hello"], "notes.txt"));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("We couldn't read this file. Save it as .xlsx and try again.");
    await upload(dialog, new File([new Uint8Array([1, 2, 3])], "broken.xlsx"));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("We couldn't read this file.");
  });
});

describe("import: match columns", () => {
  it("should match the columns by name, show the first 3 rows, and go back", async () => {
    const dialog = await openImport();
    await upload(dialog, sheet(GOOD));
    expect(await within(dialog).findByText("Match your columns to the fields")).toBeInTheDocument();
    const select = (name: string): HTMLSelectElement => within(dialog).getByRole("combobox", { name }) as HTMLSelectElement;
    expect(select("Part name (required)").selectedOptions[0]?.textContent).toBe("Item Name");
    expect(select("Quantity on hand (required)").selectedOptions[0]?.textContent).toBe("Qty");
    expect(select("Reorder at").selectedOptions[0]?.textContent).toBe("Min stock");
    expect(select("Code").selectedOptions[0]?.textContent).toBe("Item Code");
    const preview = within(dialog).getByRole("table", { name: "First 3 rows of your sheet" });
    expect(within(preview).getAllByRole("row")).toHaveLength(4);
    expect(within(preview).getByText("Seal")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeEnabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    expect(within(dialog).getByText("Choose file")).toBeInTheDocument();
  });

  it("should block Next, with an error on the field, while a required field has no column", async () => {
    const dialog = await openImport();
    await upload(dialog, sheet([["Thing", "Weight"], ["Seals", 3]]));
    expect(await within(dialog).findByText("Choose the column with the part name.")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose the column with the quantity on hand.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeDisabled();
    expect(within(dialog).getByRole("combobox", { name: "Part name (required)" })).toHaveAttribute("aria-invalid", "true");
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Part name (required)" }), "Thing");
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Quantity on hand (required)" }), "Weight");
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("should not let one column serve two fields", async () => {
    const dialog = await openImport();
    await upload(dialog, sheet(GOOD));
    await userEvent.selectOptions(await within(dialog).findByRole("combobox", { name: "Rack" }), "Qty");
    expect((await within(dialog).findAllByText(/already used for/)).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeDisabled();
  });
});

describe("import: check and done", () => {
  async function toCheck(seen = serveImport(ONE_PROBLEM)): Promise<{ dialog: HTMLElement; seen: Seen }> {
    const dialog = await openImport();
    await upload(dialog, sheet(GOOD));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Next" }));
    await within(dialog).findByText("2 ready");
    return { dialog, seen };
  }

  it("should check the sheet on the server first, with the column mapping and the rows with their sheet row numbers", async () => {
    const { seen } = await toCheck();
    expect(seen.validate).toEqual([
      {
        mapping: { fields: { name: 0, partNo: 1, category: 2, rack: 3, qty: 4, minStock: 5, code: 6 } },
        rows: [
          { row: 2, cells: ["Seal", "S-1", "Seals", "R1", 5, 2, null] },
          { row: 3, cells: ["Pin", "P-1", "Pins", "R2", 9, 3, null] },
          { row: 4, cells: ["Washer", "W-1", null, null, "ten", null, null] },
        ],
      },
    ]);
  });

  it("should show counts, the problem rows in plain words, the options and the real number on the Import button", async () => {
    const { dialog } = await toCheck();
    expect(within(dialog).getByText("parts.xlsx")).toBeInTheDocument();
    expect(within(dialog).getByText("Stock · 3 rows · 7 columns matched")).toBeInTheDocument();
    expect(within(dialog).getByText("1 need fixing")).toBeInTheDocument();
    expect(within(dialog).getByText("1 already exist")).toBeInTheDocument();
    const problems = within(dialog).getByRole("table", { name: "Rows that need fixing" });
    expect(within(problems).getByRole("rowheader", { name: "4" })).toBeInTheDocument();
    expect(within(problems).getByText('Quantity must be a whole number. Found "ten".')).toBeInTheDocument();
    expect(within(problems).getByText("Write a whole number, like 10.")).toBeInTheDocument();
    expect(within(dialog).getByText(/The 1 row with problems is skipped/)).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "If a part already exists" })).toHaveValue("update");
    expect(within(dialog).getByRole("checkbox", { name: "Print labels for new parts after import" })).toBeChecked();
    expect(within(dialog).getByRole("button", { name: "Import 3 parts" })).toBeEnabled();
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "If a part already exists" }), "Skip it");
    expect(within(dialog).getByRole("button", { name: "Import 2 parts" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Download problem rows" })).toBeInTheDocument();
  });

  it("should import only the rows without problems, with an Idempotency-Key, and finish with the totals and a toast", async () => {
    const { dialog, seen } = await toCheck();
    await userEvent.click(within(dialog).getByRole("button", { name: "Import 3 parts" }));
    expect(await within(dialog).findByText("2 parts added, 1 updated, 0 skipped")).toBeInTheDocument();
    expect(seen.commit).toHaveLength(1);
    expect(seen.commit[0]?.rows.map((r) => r.row)).toEqual([2, 3]);
    expect(seen.commit[0]?.onExisting).toBe("update");
    expect(seen.keys[0]).toMatch(/^import-[A-Za-z0-9-]+-0$/);
    expect(await screen.findByText("Imported 3 parts")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Print 2 labels" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(within(within(dialog).getByRole("list", { name: "Import steps" })).getAllByRole("listitem")[3]).toHaveAttribute("aria-current", "step");
  });

  it("should send Skip it when that is chosen, and leave out the print button when labels are not wanted", async () => {
    const { dialog, seen } = await toCheck();
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "If a part already exists" }), "Skip it");
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Print labels for new parts after import" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Import 2 parts" }));
    await within(dialog).findByText(/parts added/);
    expect(seen.commit[0]?.onExisting).toBe("skip");
    expect(within(dialog).queryByRole("button", { name: /^Print \d+ labels?$/ })).not.toBeInTheDocument();
  });

  it("should print the labels of the new parts from the Done step", async () => {
    vi.spyOn(window, "print").mockImplementation(() => void window.dispatchEvent(new Event("afterprint")));
    const asked: string[] = [];
    const { dialog } = await toCheck();
    server.use(
      http.get("/api/parts", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(listOf([part({ sku: "SP-0008", name: "Seal" }), part({ sku: "SP-0009", name: "Pin" })], 2));
      }),
    );
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 3 parts" }));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Print 2 labels" }));
    expect(await screen.findByRole("dialog", { name: "Did the labels print correctly?" })).toBeInTheDocument();
    expect(asked.some((q) => q.includes("ids=SP-0008,SP-0009") || q.includes("ids=SP-0008%2CSP-0009"))).toBe(true);
    expect(document.querySelectorAll(".label-sheet .label")).toHaveLength(2);
  });

  it("should go back to the columns, or to a new file, from the Check step", async () => {
    const { dialog } = await toCheck();
    await userEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    expect(await within(dialog).findByText("Match your columns to the fields")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    await within(dialog).findByText("2 ready");
    await userEvent.click(within(dialog).getByRole("button", { name: "Change file" }));
    expect(within(dialog).getByText("Choose file")).toBeInTheDocument();
  });

  it("should show the server's words when checking fails, and check again on Retry", async () => {
    let calls = 0;
    server.use(
      http.post("/api/parts/import/validate", () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 }) : ENVELOPE(ONE_PROBLEM);
      }),
    );
    const dialog = await openImport();
    await upload(dialog, sheet(GOOD));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Next" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(await within(dialog).findByText("2 ready")).toBeInTheDocument();
  });

  it("should not offer Import when nothing can be imported", async () => {
    serveImport({ ready: 0, existing: 0, problems: [{ row: 2, field: "name", message: "Part name is missing.", fix: "Add a name in column A." }] });
    const dialog = await openImport();
    await upload(dialog, sheet(GOOD));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Next" }));
    expect(await within(dialog).findByRole("button", { name: "Import 0 parts" })).toBeDisabled();
  });

  it("should send a large sheet in chunks with progress, and say how far it got if one chunk fails", async () => {
    const rows = [HEADERS, ...Array.from({ length: 1001 }, (_, i) => [`Part ${i}`, null, null, null, 1, null, null])];
    let commits = 0;
    server.use(
      http.post("/api/parts/import/validate", () => ENVELOPE({ ready: 1001, existing: 0, problems: [] })),
      http.post("/api/parts/import/commit", () => {
        commits += 1;
        if (commits === 2) return HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 });
        return ENVELOPE({ added: 500, updated: 0, skipped: 0, newPartIds: [] });
      }),
    );
    const dialog = await openImport();
    await upload(dialog, sheet(rows));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Next" }));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 1,001 parts" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The first 500 rows were saved. Import again to finish");
    expect(commits).toBe(2);
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Import 1,001 parts" })).toBeEnabled());
  });
});
