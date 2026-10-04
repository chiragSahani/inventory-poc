import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { listOf, part, serveList, servePart, signIn } from "../test/parts";
import { renderApp } from "../test/utils";
import type { Part } from "../lib/parts";

const bearing = part({
  sku: "SP-0001",
  name: "Ball bearing 6205",
  partNo: "BRG-6205",
  category: "Bearings",
  rack: "R2-B4",
  onHand: 12,
  minStock: 4,
  printedAt: "2026-10-01T00:00:00Z",
});
const brake = part({
  sku: "SP-0002",
  name: "Brake pad set",
  partNo: null,
  category: "Brakes",
  rack: "R1",
  onHand: 3,
  minStock: 4,
});
const filter = part({
  sku: "SP-0003",
  name: "Air filter",
  partNo: null,
  category: null,
  rack: null,
  onHand: 0,
  minStock: 2,
});
const three = (): ReturnType<typeof listOf> => listOf([bearing, brake, filter], 3, 1, ["Bearings", "Brakes"]);

async function open(
  role: "admin" | "manager" | "store" | "mechanic" = "manager",
  route = "/parts",
): Promise<void> {
  signIn(role);
  renderApp(route);
  await screen.findByRole("link", { name: /Ball bearing 6205/ });
}

describe("parts list", () => {
  it("should show the header, the subtitle and one table with the part as the row header", async () => {
    serveList(three());
    await open();
    expect(screen.getByRole("heading", { level: 1, name: "Parts" })).toBeInTheDocument();
    expect(await screen.findByText("3 parts across 2 categories · 2 labels not printed")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Parts" });
    expect(within(table).getByRole("rowheader", { name: /Ball bearing 6205/ })).toHaveTextContent("BRG-6205");
    for (const name of ["Code", "Category", "Rack", "On hand", "Stock", "Label"]) {
      expect(within(table).getByRole("columnheader", { name })).toBeInTheDocument();
    }
    expect(within(table).getByRole("columnheader", { name: "Part" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("should drop the label count from the subtitle when every label is printed", async () => {
    serveList(listOf([bearing], 1, 1, ["Bearings"]));
    await open();
    expect(await screen.findByText("1 part across 1 category")).toBeInTheDocument();
  });

  it("should show a word and an icon for every stock level and label status", async () => {
    serveList(three());
    await open();
    const table = screen.getByRole("table", { name: "Parts" });
    expect(within(table).getByText("In stock")).toBeInTheDocument();
    expect(within(table).getByText("Low")).toBeInTheDocument();
    expect(within(table).getByText("Out of stock")).toBeInTheDocument();
    expect(within(table).getByText("Printed")).toBeInTheDocument();
    expect(within(table).getAllByText("Not printed")).toHaveLength(2);
    expect(within(table).getByRole("meter", { name: "Stock level for Ball bearing 6205" })).toHaveAttribute(
      "aria-valuemax",
      "8",
    );
  });

  it("should name every icon button after its part", async () => {
    serveList(three());
    await open();
    expect(screen.getByRole("button", { name: "Print label for Brake pad set" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More actions for Brake pad set" })).toBeInTheDocument();
  });

  it("should open the part when the row is clicked away from its controls", async () => {
    serveList(three());
    servePart(brake);
    await open();
    await userEvent.click(within(screen.getByRole("table", { name: "Parts" })).getByText("Brakes"));
    expect(await screen.findByRole("heading", { name: "Brake pad set" })).toBeInTheDocument();
  });
});

describe("filters, search, sort and paging in the URL", () => {
  it("should send the filter, with counts on each choice, when a choice is made", async () => {
    const seen = serveList(three());
    await open();
    expect(screen.getByRole("radiogroup", { name: "Filter parts" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^All\s*3/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Not printed\s*2/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /^Low/ }));
    await waitFor(() => expect(seen.at(-1)).toContain("filter=low"));
    await userEvent.click(screen.getByRole("radio", { name: /^All/ }));
    await waitFor(() => expect(seen.at(-1)).not.toContain("filter="));
  });

  it("should send q once, after a 150 ms pause, and clear it with the Clear button", async () => {
    const seen = serveList(three());
    await open();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search parts" }), "bear");
    await waitFor(() => expect(seen.at(-1)).toContain("q=bear"));
    expect(seen.filter((s) => s.includes("q="))).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => expect(seen.at(-1)).not.toContain("q="));
  });

  it("should focus the search when / is pressed", async () => {
    serveList(three());
    await open();
    await userEvent.keyboard("/");
    expect(screen.getByRole("searchbox", { name: "Search parts" })).toHaveFocus();
  });

  it("should send the category and go back to page 1", async () => {
    const seen = serveList(three());
    await open("manager", "/parts?page=2");
    await userEvent.selectOptions(screen.getByLabelText("Category"), "Brakes");
    await waitFor(() => expect(seen.at(-1)).toContain("category=Brakes"));
    expect(seen.at(-1)).toContain("page=1");
  });

  it("should filter by vendor, offering the blacklisted ones too, and keep it in the URL", async () => {
    server.use(
      http.get("/api/suppliers", () =>
        HttpResponse.json({
          success: true,
          data: [
            { id: "v1", name: "Lohia Corp", leadDays: 7, blacklisted: false },
            { id: "v2", name: "Porwal Tech Corp", leadDays: 7, blacklisted: false },
            { id: "v3", name: "New Long India", leadDays: 7, blacklisted: true },
          ],
          error: null,
          meta: { page: 1, limit: 100, total: 3 },
        }),
      ),
    );
    const seen = serveList(three());
    await open();
    const select = screen.getByLabelText("Vendor") as HTMLSelectElement;
    await waitFor(() => expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["All vendors", "Lohia Corp", "Porwal Tech Corp", "New Long India (blacklisted)"]));
    await userEvent.selectOptions(select, "Lohia Corp");
    await waitFor(() => expect(seen.at(-1)).toContain("vendor=v1"));
    await userEvent.selectOptions(select, "All vendors");
    await waitFor(() => expect(seen.at(-1)).not.toContain("vendor="));
  });

  it("should start from a vendor in the URL, as from a link on the Vendors page", async () => {
    const seen = serveList(three());
    await open("manager", "/parts?vendor=v2");
    expect(seen[0]).toContain("vendor=v2");
  });

  it("should sort by a column header, then flip the direction, and mark it with aria-sort", async () => {
    const seen = serveList(three());
    await open();
    await userEvent.click(screen.getByRole("button", { name: "On hand" }));
    await waitFor(() => expect(seen.at(-1)).toContain("sort=onHand&dir=asc"));
    await waitFor(() =>
      expect(screen.getByRole("columnheader", { name: "On hand" })).toHaveAttribute("aria-sort", "ascending"),
    );
    await userEvent.click(screen.getByRole("button", { name: "On hand" }));
    await waitFor(() => expect(seen.at(-1)).toContain("sort=onHand&dir=desc"));
    expect(screen.getByRole("columnheader", { name: "On hand" })).toHaveAttribute("aria-sort", "descending");
  });

  it("should start from the URL", async () => {
    const seen = serveList(three());
    await open("manager", "/parts?q=pad&filter=out&category=Brakes&sort=stock&dir=desc&page=3");
    expect(seen[0]).toContain("q=pad");
    expect(seen[0]).toContain("filter=out");
    expect(seen[0]).toContain("category=Brakes");
    expect(seen[0]).toContain("sort=stock&dir=desc");
    expect(seen[0]).toContain("page=3");
    expect(screen.getByRole("searchbox", { name: "Search parts" })).toHaveValue("pad");
  });

  it("should page through 25 at a time and say which parts are shown", async () => {
    const all: Part[] = Array.from({ length: 60 }, (_, i) =>
      part({ sku: `SP-${i + 1}`, name: `Part ${i + 1}` }),
    );
    const seen = serveList((s) =>
      listOf(
        all.slice((Number(s.get("page")) - 1) * 25, Number(s.get("page")) * 25),
        60,
        Number(s.get("page")),
      ),
    );
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByText("1–25 of 60")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("26–50 of 60")).toBeInTheDocument();
    expect(seen.at(-1)).toContain("page=2");
  });

  it("should say no parts match, and clear the filters from the Alert", async () => {
    serveList((s) => (s.get("q") ? listOf([], 0) : three()));
    await open();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search parts" }), "zzz");
    const alert = (await screen.findByText("No parts match")).closest("[role='status']") as HTMLElement;
    expect(alert).toHaveTextContent("No parts match");
    expect(alert).toHaveTextContent("Try a different name, code or part number, or clear the filter.");
    await userEvent.click(within(alert).getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("link", { name: /Ball bearing 6205/ })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search parts" })).toHaveValue("");
  });

  it("should show the server's message with a retry when the list fails", async () => {
    server.use(
      http.get("/api/parts", () =>
        HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 }),
      ),
    );
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("selecting and printing labels", () => {
  const printing = (): ReturnType<typeof vi.spyOn> =>
    vi.spyOn(window, "print").mockImplementation(() => void window.dispatchEvent(new Event("afterprint")));
  afterEach(() => vi.restoreAllMocks());

  it("should show a bulk bar with the count, Export and Clear selection when rows are selected", async () => {
    serveList(three());
    await open();
    expect(screen.queryByRole("button", { name: "Clear selection" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Ball bearing 6205" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Brake pad set" }));
    expect(screen.getAllByText("2 selected").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Print 2 labels" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select all parts on this page" })).toBePartiallyChecked();
    await userEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByRole("checkbox", { name: "Select Ball bearing 6205" })).not.toBeChecked();
  });

  it("should select every row on the page with the header checkbox", async () => {
    serveList(three());
    await open();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all parts on this page" }));
    expect(screen.getAllByText("3 selected").length).toBeGreaterThan(0);
  });

  it("should print the selected labels, ask if they came out right, and mark them only after Yes", async () => {
    const print = printing();
    let marked: unknown = null;
    server.use(
      http.post(
        "/api/labels/printed",
        async ({ request }) => (
          (marked = await request.json()),
          HttpResponse.json({ success: true, data: { marked: 2 }, error: null, meta: null })
        ),
      ),
    );
    serveList(three());
    await open();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Ball bearing 6205" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Brake pad set" }));
    await userEvent.click(screen.getByRole("button", { name: "Print 2 labels" }));
    const dialog = await screen.findByRole("dialog", { name: "Did the labels print correctly?" });
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(".label-sheet .label")).toHaveLength(2);
    expect(document.querySelector(".label-sheet svg")).not.toBeNull();
    expect(marked).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Yes, mark as printed" }));
    await waitFor(() => expect(marked).toEqual({ partIds: ["SP-0001", "SP-0002"] }));
    expect(await screen.findByText("Marked 2 labels as printed")).toBeInTheDocument();
  });

  it("should print again and mark nothing when the answer is No", async () => {
    const print = printing();
    let marked = false;
    server.use(http.post("/api/labels/printed", () => ((marked = true), HttpResponse.json({}))));
    serveList(three());
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Print label for Brake pad set" }));
    const dialog = await screen.findByRole("dialog", { name: "Did the labels print correctly?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "No, try again" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByRole("dialog", { name: "Did the labels print correctly?" }),
    ).toBeInTheDocument();
    expect(marked).toBe(false);
  });

  it("should print every label not printed yet when nothing is selected", async () => {
    const print = printing();
    const seen = serveList(three());
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Print labels" }));
    await screen.findByRole("dialog", { name: "Did the labels print correctly?" });
    expect(seen.some((s) => s.includes("filter=unprinted") && s.includes("limit=100"))).toBe(true);
    expect(print).toHaveBeenCalled();
  });
});

describe("row menu and delete", () => {
  it("should offer Edit, Adjust stock, View history and Delete to the admin, and open the menu by keyboard", async () => {
    serveList(three());
    await open("admin");
    const trigger = screen.getByRole("button", { name: "More actions for Brake pad set" });
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    const menu = await screen.findByRole("menu", { name: "More actions for Brake pad set" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Edit", "Adjust stock", "View history", "Delete"]);
    expect(within(menu).getByRole("menuitem", { name: "Edit" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(within(menu).getByRole("menuitem", { name: "View history" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("should hide Delete from a manager and Edit from a mechanic", async () => {
    serveList(three());
    await open("manager");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Brake pad set" }));
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Edit" })).toBeInTheDocument();
  });

  it("should delete after a confirmation, and show the server's reason when it refuses", async () => {
    serveList(three());
    let deleted = "";
    server.use(
      http.delete("/api/parts/:sku", ({ params }) => {
        if (params.sku === "SP-0001")
          return HttpResponse.json(
            { error: "This part has stock history, so it can't be deleted." },
            { status: 409 },
          );
        deleted = String(params.sku);
        return HttpResponse.json({ success: true, data: { deleted: true }, error: null, meta: null });
      }),
    );
    await open("admin");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Ball bearing 6205" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    let dialog = await screen.findByRole("dialog", { name: "Delete Ball bearing 6205?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete part" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("stock history");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await userEvent.click(screen.getByRole("button", { name: "More actions for Air filter" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    dialog = await screen.findByRole("dialog", { name: "Delete Air filter?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete part" }));
    expect(await screen.findByText("Deleted Air filter")).toBeInTheDocument();
    expect(deleted).toBe("SP-0003");
  });
});

describe("empty state", () => {
  it("should offer the Excel upload and show what the sheet needs when there are no parts", async () => {
    serveList(listOf([]));
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByRole("heading", { name: "Add your parts" })).toBeInTheDocument();
    expect(screen.getByText("No parts yet")).toBeInTheDocument();
    expect(screen.getByText(/Upload the Excel sheet you already keep/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload Excel sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add one part" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Print labels" })).not.toBeInTheDocument();
    const needs = screen.getByRole("table", { name: "Columns the Excel sheet can have" });
    for (const field of [
      "Part name",
      "Part number",
      "Category",
      "Rack",
      "Quantity on hand",
      "Reorder at",
      "Code",
    ]) {
      expect(within(needs).getByRole("rowheader", { name: field })).toBeInTheDocument();
    }
    expect(within(needs).getAllByText(/^Required/)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Download template" })).toBeInTheDocument();
    expect(screen.getByText(/Column names can differ/)).toBeInTheDocument();
  });

  it("should tell a store user that a manager adds the parts", async () => {
    serveList(listOf([]));
    signIn("store");
    renderApp("/parts");
    expect(await screen.findByRole("heading", { name: "No parts yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload Excel sheet" })).not.toBeInTheDocument();
  });
});

describe("roles", () => {
  it("should give a mechanic a list to read and nothing to change", async () => {
    serveList(three());
    await open("mechanic");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    for (const name of ["Add part", "Upload Excel", "Print labels", "Print label for Brake pad set"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole("button", { name: "More actions for Brake pad set" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["View history"]);
  });

  it("should let a store user print but not add or upload", async () => {
    serveList(three());
    await open("store");
    expect(screen.getByRole("button", { name: "Print labels" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add part" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload Excel" })).not.toBeInTheDocument();
  });

  it("should show Upload Excel, Print labels and Add part, in that order, to a manager", async () => {
    serveList(three());
    await open("manager");
    const header = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
    expect(
      within(header)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Upload Excel", "Print labels", "Add part"]);
  });
});

describe("on a phone", () => {
  const desktop = window.matchMedia;
  afterEach(() => {
    window.matchMedia = desktop;
  });
  function phone(): void {
    window.matchMedia = ((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }

  it("should show a card for each part with a link to the detail page, and no table", async () => {
    phone();
    serveList(three());
    await open();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const card = screen.getByRole("link", { name: /Ball bearing 6205/ });
    expect(card).toHaveAttribute("href", "/parts/SP-0001");
    expect(card).toHaveTextContent("SP-0001 · R2-B4");
    expect(card).toHaveTextContent("In stock");
    expect(card).toHaveTextContent("Printed");
  });

  it("should put Add part above the tab bar, say imports need a computer, and keep search behind an icon", async () => {
    phone();
    serveList(three());
    await open();
    expect(screen.getByRole("button", { name: "Add part" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload Excel" })).not.toBeInTheDocument();
    expect(screen.getByText("Upload from a computer")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Search parts" }));
    expect(screen.getByRole("searchbox", { name: "Search parts" })).toBeInTheDocument();
  });

  it("should open the Add new part page", async () => {
    phone();
    serveList(three());
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Add part" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Add new part" })).toBeInTheDocument();
  });
});
