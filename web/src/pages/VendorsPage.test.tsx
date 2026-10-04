import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";
import type { Vendor } from "../lib/vendors";

const lohia: Vendor = { id: "v1", name: "Lohia Corp", waPhone: "915123045100", leadDays: 7, blacklisted: false, partCount: 12, stats: { openOrders: 2, avgLeadDays: 6.5, onTimePct: 80, spendThisYear: 125000 } };
const porwal: Vendor = { id: "v2", name: "Porwal Tech Corp", leadDays: 10, blacklisted: false, partCount: 0 };
const newLong: Vendor = { id: "v3", name: "New Long India", leadDays: 5, blacklisted: true, blacklistReason: "Late deliveries", partCount: 4 };

const envelope = (items: Vendor[]): Response =>
  HttpResponse.json({ success: true, data: items, error: null, meta: { page: 1, limit: 100, total: items.length } });
const ok = (data: unknown = {}): Response => HttpResponse.json({ success: true, data, error: null, meta: null });

function serve(items: Vendor[] = [lohia, porwal, newLong]): void {
  server.use(http.get("/api/suppliers", () => envelope(items)));
}
async function open(role: "admin" | "manager" | "store" = "admin", rows = true): Promise<void> {
  signIn(role);
  renderApp("/vendors");
  await screen.findByRole("heading", { level: 1, name: "Vendors" });
  if (rows) await screen.findByRole("table", { name: "Vendors" });
}

describe("vendors page", () => {
  it("should list the vendors with status in words, lead time, parts and the reason for a blacklist", async () => {
    serve();
    await open();
    expect(await screen.findByText("3 vendors · 1 blacklisted")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Vendors" });
    const row = (name: string): HTMLElement => within(table).getByRole("rowheader", { name: new RegExp(name) }).closest("tr") as HTMLElement;
    expect(within(row("Lohia Corp")).getByText("Active")).toBeInTheDocument();
    expect(within(row("Lohia Corp")).getByText("6.5 days")).toBeInTheDocument();
    expect(within(row("Lohia Corp")).getByText("80%")).toBeInTheDocument();
    expect(within(row("Lohia Corp")).getByText("₹1,25,000")).toBeInTheDocument();
    expect(within(row("Lohia Corp")).getByRole("link", { name: "Lohia Corp" })).toHaveAttribute("href", "/vendors/v1");
    expect(within(row("Porwal Tech Corp")).getByText("10 days (usual)")).toBeInTheDocument();
    expect(within(row("Lohia Corp")).getByRole("link", { name: "12 parts from Lohia Corp" })).toHaveAttribute("href", "/parts?vendor=v1");
    expect(within(row("New Long India")).getByText("Blacklisted")).toBeInTheDocument();
    expect(within(row("New Long India")).getByText("Late deliveries")).toBeInTheDocument();
  });

  it("should add a vendor, checking the name and GSTIN first", async () => {
    serve();
    let body: unknown;
    server.use(http.post("/api/suppliers", async ({ request }) => ((body = await request.json()), ok({ ...lohia, id: "v9", name: "Bharat Tools" }))));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Add vendor" }));
    const dialog = await screen.findByRole("dialog", { name: "Add vendor" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Add vendor" }));
    expect(await within(dialog).findByText("Enter the vendor's name.")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Vendor name" }), "Bharat Tools");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "GSTIN" }), "nope");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add vendor" }));
    expect(await within(dialog).findByText(/GSTIN should be 15 characters/)).toBeInTheDocument();
    await userEvent.clear(within(dialog).getByRole("textbox", { name: "GSTIN" }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "WhatsApp number" }), "+91 98765 43210");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add vendor" }));
    expect(await screen.findByText("Added Bharat Tools")).toBeInTheDocument();
    expect(body).toEqual({ name: "Bharat Tools", waPhone: "919876543210", leadDays: 7 });
  });

  it("should blacklist with a reason, and reinstate", async () => {
    serve();
    const sent: unknown[] = [];
    server.use(http.patch("/api/suppliers/:id", async ({ request }) => (sent.push(await request.json()), ok(lohia))));
    await open("manager");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Lohia Corp" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Blacklist" }));
    const dialog = await screen.findByRole("dialog", { name: "Blacklist Lohia Corp?" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Reason" }), "Wrong parts");
    await userEvent.click(within(dialog).getByRole("button", { name: "Blacklist vendor" }));
    expect(await screen.findByText("Blacklisted Lohia Corp")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More actions for New Long India" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Reinstate" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Reinstate New Long India?" })).getByRole("button", { name: "Reinstate vendor" }));
    expect(await screen.findByText("Reinstated New Long India")).toBeInTheDocument();
    expect(sent).toEqual([{ blacklisted: true, blacklistReason: "Wrong parts" }, { blacklisted: false }]);
  });

  it("should let only the owner delete, and show the server's reason when a vendor has orders", async () => {
    serve();
    server.use(
      http.delete("/api/suppliers/:id", ({ params }) =>
        params.id === "v1"
          ? HttpResponse.json({ error: "This vendor has purchase orders, so it can't be deleted. Blacklist it instead." }, { status: 409 })
          : ok({ deleted: true }),
      ),
    );
    await open("admin");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Lohia Corp" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    let dialog = await screen.findByRole("dialog", { name: "Delete Lohia Corp?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete vendor" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Blacklist it instead");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "More actions for Porwal Tech Corp" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    dialog = await screen.findByRole("dialog", { name: "Delete Porwal Tech Corp?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete vendor" }));
    expect(await screen.findByText("Deleted Porwal Tech Corp")).toBeInTheDocument();
  });

  it("should hide Delete from a manager, and every action from a store user", async () => {
    serve();
    await open("manager");
    await userEvent.click(screen.getByRole("button", { name: "More actions for Lohia Corp" }));
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Blacklist" })).toBeInTheDocument();
  });

  it("should give a store user a list to read", async () => {
    serve();
    await open("store");
    expect(await screen.findByRole("table", { name: "Vendors" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add vendor" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /More actions/ })).not.toBeInTheDocument();
  });

  it("should invite the first vendor from an empty page", async () => {
    serve([]);
    await open("admin", false);
    expect(await screen.findByRole("heading", { name: "Add your vendors" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Add vendor" }).length).toBe(2));
  });

  it("should send a mechanic home: vendors are not for them", async () => {
    serve();
    signIn("mechanic");
    renderApp("/vendors");
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Vendors" })).not.toBeInTheDocument());
  });
});
