import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/server";
import { listOf, part, serveList, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";

const VENDORS = [
  { id: "v1", name: "Lohia Corp", leadDays: 7, blacklisted: false, partCount: 3 },
  { id: "v2", name: "Porwal Tech Corp", leadDays: 7, blacklisted: false, partCount: 1 },
  { id: "v3", name: "New Long India", leadDays: 7, blacklisted: true, partCount: 0 },
];

function serveCodes(taken: string[] = []): void {
  server.use(
    http.get("/api/parts/next-code", () => HttpResponse.json({ code: "SP-0007" })),
    http.get("/api/parts/by-code/:code", ({ params }) => {
      const code = String(params.code);
      if (taken.includes(code)) return HttpResponse.json({ sku: code, name: "Other" });
      return HttpResponse.json({ error: `No part has the code ${code}.` }, { status: 404 });
    }),
  );
}

async function openAdd(): Promise<HTMLElement> {
  serveList(listOf([part()], 1, 1, ["Bearings", "Brakes"]));
  signIn("manager");
  renderApp("/parts");
  await userEvent.click(await screen.findByRole("button", { name: "Add part" }));
  return screen.findByRole("dialog", { name: "Add part" });
}

const field = (dialog: HTMLElement, name: string): HTMLElement => within(dialog).getByRole("textbox", { name });
afterEach(() => vi.restoreAllMocks());

describe("add part", () => {
  it("should suggest the next code and offer the categories and Add new category", async () => {
    serveCodes();
    const dialog = await openAdd();
    await waitFor(() => expect(field(dialog, "Code")).toHaveValue("SP-0007"));
    const options = within(within(dialog).getByRole("combobox", { name: "Category" })).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["No category", "Bearings", "Brakes", "Add new category"]);
    expect(within(dialog).getByRole("checkbox", { name: "Print label after saving" })).toBeChecked();
  });

  it("should check the name on blur and on submit, send nothing, and move focus to the first error", async () => {
    serveCodes();
    let posted = false;
    server.use(http.post("/api/parts", () => ((posted = true), HttpResponse.json(part(), { status: 201 }))));
    const dialog = await openAdd();
    const name = field(dialog, "Part name");
    await userEvent.click(name);
    await userEvent.tab();
    expect(await within(dialog).findByText("Enter the part name.")).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    await waitFor(() => expect(name).toHaveFocus());
    expect(posted).toBe(false);
  });

  it("should ask for the new category when Add new category is chosen", async () => {
    serveCodes();
    const dialog = await openAdd();
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Category" }), "Add new category");
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await within(dialog).findByText("Enter the new category, or pick one from the list.")).toBeInTheDocument();
  });

  it("should send the details, leave the code to the server when it is unchanged, and offer the label", async () => {
    serveCodes();
    const print = vi.spyOn(window, "print").mockImplementation(() => void window.dispatchEvent(new Event("afterprint")));
    let body: unknown;
    server.use(
      http.post("/api/parts", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(part({ sku: "SP-0007", name: "Felt pad" }), { status: 201 });
      }),
    );
    const dialog = await openAdd();
    await waitFor(() => expect(field(dialog, "Code")).toHaveValue("SP-0007"));
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    await userEvent.type(field(dialog, "Part number"), "FP-1");
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Category" }), "Add new category");
    await userEvent.type(field(dialog, "New category"), "Pads");
    await userEvent.type(field(dialog, "Rack"), "R2");
    await userEvent.type(field(dialog, "Quantity on hand"), "12");
    await userEvent.type(field(dialog, "Reorder at"), "4");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await screen.findByText("Added Felt pad")).toBeInTheDocument();
    expect(body).toEqual({ name: "Felt pad", partNo: "FP-1", category: "Pads", rack: "R2", tracking: "bulk", minStock: 4, openingStock: 12 });
    expect(await screen.findByRole("dialog", { name: "Did the labels print correctly?" })).toBeInTheDocument();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("should send serial for a big part, with a hint that each piece gets its own label", async () => {
    serveCodes();
    let body: { tracking?: string } = {};
    server.use(http.post("/api/parts", async ({ request }) => ((body = (await request.json()) as { tracking?: string }), HttpResponse.json(part({ sku: "SP-0007" }), { status: 201 }))));
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Gearbox");
    expect(within(dialog).getByText("One label for the whole box. You enter the count by hand.")).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Part size" }), "Big (a label on each piece)");
    expect(within(dialog).getByText("A label on each piece.")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    await screen.findByText("Added Ball bearing 6205");
    expect(body.tracking).toBe("serial");
  });

  it("should offer the vendors that are not blacklisted and send the ones ticked", async () => {
    serveCodes();
    server.use(http.get("/api/suppliers", () => HttpResponse.json({ success: true, data: VENDORS, error: null, meta: { page: 1, limit: 100, total: 3 } })));
    let body: { supplierIds?: string[] } = {};
    server.use(http.post("/api/parts", async ({ request }) => ((body = (await request.json()) as { supplierIds?: string[] }), HttpResponse.json(part({ sku: "SP-0007" }), { status: 201 }))));
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Roller cap");
    expect(await within(dialog).findByRole("checkbox", { name: "Lohia Corp" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("checkbox", { name: "New Long India" })).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Lohia Corp" }));
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Porwal Tech Corp" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    await screen.findByText("Added Ball bearing 6205");
    expect(body.supplierIds).toEqual(["v1", "v2"]);
  });

  it("should not print when Print label after saving is unchecked, and send a code that was typed", async () => {
    serveCodes();
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    let body: { sku?: string } = {};
    server.use(http.post("/api/parts", async ({ request }) => ((body = (await request.json()) as { sku?: string }), HttpResponse.json(part({ sku: "ACC-9" }), { status: 201 }))));
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    const code = field(dialog, "Code");
    await userEvent.clear(code);
    await userEvent.type(code, "ACC-9");
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Print label after saving" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await screen.findByText("Added Ball bearing 6205")).toBeInTheDocument();
    expect(body.sku).toBe("ACC-9");
    expect(print).not.toHaveBeenCalled();
  });

  it("should say a code is used by another part, live, and block saving until it is changed", async () => {
    serveCodes(["SP-0001"]);
    let posted = false;
    server.use(http.post("/api/parts", () => ((posted = true), HttpResponse.json(part(), { status: 201 }))));
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    const code = field(dialog, "Code");
    await userEvent.clear(code);
    await userEvent.type(code, "SP-0001");
    expect(await within(dialog).findByText("Code SP-0001 is used by another part.")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(posted).toBe(false);
    await userEvent.clear(code);
    await userEvent.type(code, "SP-0002");
    await waitFor(() => expect(within(dialog).queryByText(/is used by another part/)).not.toBeInTheDocument());
  });

  it("should refuse a code with characters a code cannot have", async () => {
    serveCodes();
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    const code = field(dialog, "Code");
    await userEvent.clear(code);
    await userEvent.type(code, "bad code!");
    await userEvent.tab();
    expect(await within(dialog).findByText(/Use letters, numbers, dot, dash or underscore/)).toBeInTheDocument();
  });

  it("should keep every value and show the server's words when saving fails", async () => {
    serveCodes();
    server.use(http.post("/api/parts", () => HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 })));
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    await userEvent.type(field(dialog, "Rack"), "R2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(field(dialog, "Part name")).toHaveValue("Felt pad");
    expect(field(dialog, "Rack")).toHaveValue("R2");
    expect(within(dialog).getByRole("button", { name: "Add part" })).toBeEnabled();
  });

  it("should start empty each time it is opened", async () => {
    serveCodes();
    const dialog = await openAdd();
    await userEvent.type(field(dialog, "Part name"), "Felt pad");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Add part" }));
    expect(field(await screen.findByRole("dialog", { name: "Add part" }), "Part name")).toHaveValue("");
  });
});
