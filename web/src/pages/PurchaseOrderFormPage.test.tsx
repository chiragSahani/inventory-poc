import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { order, serveOrder } from "../test/orders";
import { renderApp } from "../test/utils";

const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });
const posted: unknown[] = [];
const patched: unknown[] = [];

function serve(): void {
  posted.length = 0;
  patched.length = 0;
  server.use(
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
    http.get("/api/suppliers", () => ok([{ id: "v1", name: "Bosch India", leadDays: 5, blacklisted: false }, { id: "v9", name: "Banned Co", leadDays: 5, blacklisted: true }], { page: 1, limit: 100, total: 2 })),
    http.get("/api/purchase-orders/part-options", () => ok([{ id: "SP-1", name: "Brake pad set", partNo: "BP-1" }, { id: "SP-2", name: "Oil filter", partNo: null }], { page: 1, limit: 2, total: 2 })),
    http.post("/api/purchase-orders", async ({ request }) => {
      posted.push(await request.json());
      return ok(order({ id: "PO-010", status: "draft" }));
    }),
  );
}

async function open(route: string, role: "admin" | "manager" | "store" = "admin"): Promise<void> {
  serve();
  signIn(role);
  renderApp(route);
  await screen.findByRole("heading", { level: 1 });
}

describe("new purchase order", () => {
  it("should offer only vendors that are not blacklisted", async () => {
    await open("/purchase-orders/new");
    const vendor = await screen.findByRole("combobox", { name: "Vendor" });
    await waitFor(() => expect(vendor).toHaveTextContent("Bosch India"));
    expect(vendor).not.toHaveTextContent("Banned Co");
  });

  it("should say what is missing and send nothing", async () => {
    await open("/purchase-orders/new");
    await userEvent.click(screen.getByRole("button", { name: "Create draft" }));
    expect(await screen.findByText("Pick the vendor.")).toBeInTheDocument();
    expect(screen.getByText("Pick a part.")).toBeInTheDocument();
    expect(posted).toHaveLength(0);
  });

  it("should save a draft with the lines parsed, and open it", async () => {
    await open("/purchase-orders/new?vendor=v1");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Vendor" })).toHaveValue("v1"));
    await waitFor(() => expect(screen.getByRole("option", { name: "Brake pad set (BP-1)" })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Part 1" }), "SP-1");
    const qty = screen.getByRole("textbox", { name: "Quantity" });
    await userEvent.clear(qty);
    await userEvent.type(qty, "4");
    await userEvent.type(screen.getByRole("textbox", { name: "Rate (₹)" }), "250");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "GST" }), "18");
    await userEvent.click(screen.getByRole("button", { name: "Add a part" }));
    expect(screen.getByRole("combobox", { name: "Part 2" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove part 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({ supplierId: "v1", expectedOn: null, notes: null, lines: [{ sku: "SP-1", qty: 4, rate: 250, gstRate: 18 }] });
  });

  it("should warn before leaving with changes", async () => {
    await open("/purchase-orders/new");
    await userEvent.type(screen.getByRole("textbox", { name: "Notes for the vendor" }), "Gate 2");
    await userEvent.click(within(screen.getByRole("main")).getByRole("link", { name: "Purchase orders" }));
    expect(await screen.findByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
  });

  it("should let a storekeeper save a draft without picking a vendor", async () => {
    await open("/purchase-orders/new?vendor=v1", "store");
    expect(screen.getByRole("heading", { name: "New purchase order" })).toBeInTheDocument();
    expect(screen.getByText("It is saved as a draft. The owner picks the vendor and sends it.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Vendor" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("option", { name: "Brake pad set (BP-1)" })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Part 1" }), "SP-1");
    await userEvent.click(screen.getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({ expectedOn: null, notes: null, lines: [{ sku: "SP-1", qty: 1 }] });
  });
});

describe("edit purchase order", () => {
  it("should fill the form from a draft and save the changes", async () => {
    const draft = order({ id: "PO-002", status: "draft", notes: "Gate 2" });
    serveOrder(draft);
    server.use(http.patch("/api/purchase-orders/PO-002", async ({ request }) => (patched.push(await request.json()), ok(draft))));
    await open("/purchase-orders/PO-002/edit");
    expect(await screen.findByRole("heading", { level: 1, name: "Edit PO-002" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Notes for the vendor" })).toHaveValue("Gate 2");
    await userEvent.type(screen.getByRole("textbox", { name: "Notes for the vendor" }), "!");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(patched).toHaveLength(1));
    expect(patched[0]).toMatchObject({ notes: "Gate 2!", supplierId: "v1" });
  });

  it("should refuse to edit an order that has been sent", async () => {
    serveOrder(order());
    await open("/purchase-orders/PO-001/edit").catch(() => undefined);
    expect(await screen.findByText("Only a draft can be changed. This one has been sent.")).toBeInTheDocument();
  });
});

describe("money on the order form", () => {
  it("should hide rate and GST on each line when a manager writes an order", async () => {
    await open("/purchase-orders/new", "manager");
    await screen.findByRole("combobox", { name: "Part 1" });
    expect(screen.getByRole("textbox", { name: "Quantity" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Rate (₹)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "GST" })).not.toBeInTheDocument();
  });

  it("should show rate and GST on each line when the owner writes an order", async () => {
    await open("/purchase-orders/new", "admin");
    expect(await screen.findByRole("textbox", { name: "Rate (₹)" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "GST" })).toBeInTheDocument();
  });
});
