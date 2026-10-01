import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../test/server";
import { listOf, part, serveList, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";
import type { ImportPreview } from "../../lib/partImport";

const columns = {
  name: "Item name",
  partNo: null,
  qty: "Qty",
  category: null,
  machine: null,
  rack: "Rack",
  supplier: null,
  price: null,
  leadDays: null,
  minStock: null,
  lifeDays: null,
  criticality: null,
  tracking: null,
};

const preview = (counts: Partial<ImportPreview["counts"]> = {}): ImportPreview => ({
  columns,
  rows: [
    { row: 2, data: { name: "Ball bearing" }, errors: [], warnings: [], action: "add" },
    {
      row: 3,
      data: { name: "Felt pad" },
      errors: [],
      warnings: ["Stock is 4 in the app; the sheet says 9. Stock was not changed."],
      action: "update",
    },
    { row: 4, data: { name: "" }, errors: ["Part name is empty."], warnings: [], action: "error" },
  ],
  counts: { add: 1, update: 1, skip: 0, error: 1, ...counts },
});

const csv = (): File =>
  new File(["Item name,Qty,Rack\nBall bearing,5,R1\n"], "parts.csv", { type: "text/csv" });

// The multipart body is read as text so the test does not depend on how jsdom builds FormData.
function field(raw: string, name: string): string | null {
  return new RegExp(`name="${name}"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`).exec(raw)?.[1] ?? null;
}

function serveImport(previews: ImportPreview[]): {
  mappings: Array<Record<string, string | null> | null>;
  commits: number;
} {
  const seen = { mappings: [] as Array<Record<string, string | null> | null>, commits: 0 };
  let i = 0;
  server.use(
    http.post("/api/parts/import", async ({ request }) => {
      const raw = await request.text();
      const mode = new URL(request.url).searchParams.get("mode");
      const mapping = field(raw, "mapping");
      if (mode === "commit") {
        seen.commits += 1;
        return HttpResponse.json({ created: 1, updated: 1, skipped: 0 });
      }
      seen.mappings.push(mapping ? (JSON.parse(mapping) as Record<string, string | null>) : null);
      return HttpResponse.json(previews[Math.min(i++, previews.length - 1)]);
    }),
  );
  return seen;
}

async function upload(): Promise<HTMLElement> {
  serveList(listOf([part()]));
  signIn("manager");
  renderApp("/parts");
  await userEvent.click(await screen.findByRole("button", { name: "Upload Excel" }));
  const dialog = await screen.findByRole("dialog", { name: "Upload Excel" });
  await userEvent.upload(within(dialog).getByLabelText("Choose a file"), csv());
  return dialog;
}

describe("import", () => {
  it("should show the counts, the row messages and Fix in your file after the preview", async () => {
    serveImport([preview()]);
    const dialog = await upload();
    expect(await within(dialog).findByText("Check the rows")).toBeInTheDocument();
    const rows = within(dialog).getByRole("table");
    expect(
      within(rows).getByText("Stock is 4 in the app; the sheet says 9. Stock was not changed."),
    ).toBeInTheDocument();
    expect(within(rows).getByText("Part name is empty.")).toBeInTheDocument();
    expect(within(rows).getByText("Fix in your file")).toBeInTheDocument();
    expect(within(rows).getByText("Already in list")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Import 1 new part" })).toBeEnabled();
    expect(within(dialog).getByLabelText("Part name")).toHaveValue("Item name");
  });

  it("should ask for a new preview with the changed mapping when a dropdown changes", async () => {
    const seen = serveImport([preview(), preview({ add: 2 })]);
    const dialog = await upload();
    const select = await within(dialog).findByLabelText("Part number");
    await waitFor(() => expect(within(select).getByRole("option", { name: "Rack" })).toBeInTheDocument());
    await userEvent.selectOptions(select, "Rack");
    await within(dialog).findByRole("button", { name: "Import 2 new parts" });
    expect(seen.mappings).toHaveLength(2);
    expect(seen.mappings[0]).toBeNull();
    expect(seen.mappings[1]).toMatchObject({ name: "Item name", partNo: "Rack", qty: "Qty" });
  });

  it("should commit and offer to print the new labels when Import is pressed", async () => {
    const seen = serveImport([preview()]);
    const dialog = await upload();
    await userEvent.click(await within(dialog).findByRole("button", { name: "Import 1 new part" }));
    expect(await within(dialog).findByText("Import finished")).toBeInTheDocument();
    expect(seen.commits).toBe(1);
    await userEvent.click(within(dialog).getByRole("button", { name: "Print 1 new label" }));
    const labels = await screen.findByRole("dialog", { name: "Print labels" });
    expect(within(labels).getByRole("radio", { name: /Not printed yet/ })).toBeChecked();
  });

  it("should disable Import when no row can be imported", async () => {
    serveImport([preview({ add: 0, update: 0, skip: 2, error: 1 })]);
    const dialog = await upload();
    expect(await within(dialog).findByRole("button", { name: "Import 0 new parts" })).toBeDisabled();
  });

  it("should refuse a file that is not a spreadsheet", async () => {
    serveList(listOf([part()]));
    signIn("manager");
    renderApp("/parts");
    await userEvent.click(await screen.findByRole("button", { name: "Upload Excel" }));
    const dialog = await screen.findByRole("dialog", { name: "Upload Excel" });
    await userEvent.upload(within(dialog).getByLabelText("Choose a file"), new File(["x"], "parts.pdf"), {
      applyAccept: false,
    });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Use an .xlsx, .xls or .csv file.");
  });
});
