import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { part, signIn } from "../test/parts";
import { ok } from "../test/scan";
import { renderApp } from "../test/utils";
import type { PartInsight } from "../lib/insights";

const insight = (overrides: Partial<PartInsight> = {}): PartInsight => ({
  sku: "SP-0003",
  avgDailyUsage: 2.4,
  usagePattern: "steady",
  confidence: "High",
  leadTimeDays: 6,
  leadTimeSource: "learned",
  safetyStock: 4,
  reorderPoint: { manual: 10, suggested: 19, effective: 10 },
  suggestedOrderQty: 34,
  daysOfCover: 1.7,
  onHand: 4,
  onOrder: 12,
  reserved: 2,
  available: 2,
  abc: "A",
  movementClass: "fast",
  avgCost: 118,
  stockValue: 472,
  computedAt: "2026-10-04T02:00:00.000Z",
  reasons: {
    cover: "Using about 2.4 a day over the last 90 days; the supplier usually delivers in 6 days.",
    reorderPoint: "2.4 a day for 6 days of delivery, plus 4 spare for busy days.",
  },
  ...overrides,
});

const days = Array.from({ length: 90 }, (_, i) => ({ date: new Date(Date.now() - (89 - i) * 86_400_000).toISOString().slice(0, 10), onHand: 40 - Math.floor(i / 3) }));

interface Options {
  insight?: PartInsight | "missing";
  moves?: object[];
}

function serve(options: Options = {}): { accepted: string[] } {
  const seen = { accepted: [] as string[] };
  server.use(
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
    http.get("/api/parts/SP-0003", () => ok({ ...part({ sku: "SP-0003", name: "Oil filter", partNo: "OF-1130", onHand: 4, minStock: 10, category: "Filters", rack: "R1-A2" }) })),
    http.get("/api/parts/SP-0003/qr.svg", () => new HttpResponse("<svg xmlns='http://www.w3.org/2000/svg'/>", { headers: { "Content-Type": "image/svg+xml" } })),
    http.get("/api/insights/parts/SP-0003", () => (options.insight === "missing" ? failure("No figures for this part yet.", 404) : ok(options.insight ?? insight()))),
    http.get("/api/insights/parts/SP-0003/history", () => ok({ levels: days, usageByMechanic: [{ name: "Rahul Verma", units: 30 }, { name: "Imran Sheikh", units: 12 }] })),
    http.get("/api/insights/parts/SP-0003/purchases", () =>
      ok([{ id: "PO-0001", stage: "received", supplier: "Bosch India", qty: 40, orderedAt: "2026-08-10T00:00:00.000Z", receivedAt: "2026-08-16T00:00:00.000Z", leadDays: 6 }, { id: "PO-0004", stage: "ordered", supplier: "Bosch India", qty: 12, orderedAt: "2026-10-01T00:00:00.000Z", receivedAt: null, leadDays: null }], { page: 1, limit: 2, total: 2 }),
    ),
    http.get("/api/parts/SP-0003/moves", () =>
      ok(options.moves ?? [{ id: "m2", type: "issue", qty: -5, before: 9, after: 4, ref: "R-0007 · Press 4", byName: "Sam D'Souza", createdAt: new Date().toISOString() }, { id: "m1", type: "receive", qty: 10, before: -1, after: 9, createdAt: new Date(Date.now() - 86_400_000).toISOString() }], { page: 1, limit: 25, total: 2 }),
    ),
    http.get("/api/requests", () => ok([{ id: "R-0007", sku: "SP-0003", partName: "Oil filter", mechanic: "Rahul Verma", qty: 5, createdAt: new Date().toISOString(), approvedBy: [], status: "approved", onHand: 4, reorderAt: 10, onOrder: false, requestedById: "u9" }], { page: 1, limit: 25, total: 1, totals: { pending: 0, approved: 1, declined: 0, all: 1 }, mechanics: [] })),
    http.post("/api/insights/parts/SP-0003/accept-reorder", () => {
      seen.accepted.push("SP-0003");
      return ok(insight({ reorderPoint: { manual: 19, suggested: 19, effective: 19 } }));
    }),
  );
  return seen;
}

async function open(role: "admin" | "manager" | "store" = "admin", route = "/parts/SP-0003"): Promise<void> {
  signIn(role);
  renderApp(route);
  await screen.findByRole("heading", { level: 1, name: "Oil filter" });
}

describe("part detail", () => {
  it("should show the part, its status in words, its class, and a way back", async () => {
    serve();
    await open();
    expect(screen.getByRole("link", { name: "Back to parts" })).toHaveAttribute("href", "/parts");
    expect(screen.getByText(/Part no\. OF-1130/)).toBeInTheDocument();
    expect(screen.getByText("Low")).toBeInTheDocument();
    expect((await screen.findAllByText("Class A")).length).toBeGreaterThan(0);
  });

  it("should show stock with on order, reserved and available, and what the stock is worth", async () => {
    serve();
    await open();
    const stock = await screen.findByRole("region", { name: "Stock" });
    expect(within(stock).getByText("On hand").nextElementSibling).toHaveTextContent("4");
    expect(await within(stock).findByText("Not received yet")).toBeInTheDocument();
    expect(within(stock).getByText("In requests waiting")).toBeInTheDocument();
    expect(within(stock).getByText("Available").nextElementSibling).toHaveTextContent("2");
    expect(within(stock).getByText(/Worth ₹472/)).toBeInTheDocument();
  });

  it("should show your reorder level beside the suggestion, with the reason, and let the owner accept it", async () => {
    const seen = serve();
    await open();
    const card = await screen.findByRole("region", { name: "Reorder" });
    expect(await within(card).findByText("Your level")).toBeInTheDocument();
    expect(within(card).getByText("2.4 a day for 6 days of delivery, plus 4 spare for busy days.")).toBeInTheDocument();
    expect(within(card).getByLabelText(/~2 days\. Using about 2\.4 a day over the last 90 days/)).toBeInTheDocument();
    expect(within(card).getByText("Delivery time").nextElementSibling).toHaveTextContent("6 days (learned from recent deliveries)");
    await userEvent.click(within(card).getByRole("button", { name: "Accept suggested level" }));
    await waitFor(() => expect(seen.accepted).toEqual(["SP-0003"]));
    expect(await screen.findByText("Reorder level set to 19")).toBeInTheDocument();
  });

  it("should not offer a storekeeper the accept button, and say the level stays", async () => {
    serve();
    await open("store");
    const card = await screen.findByRole("region", { name: "Reorder" });
    await within(card).findByText("Your level");
    expect(within(card).queryByRole("button", { name: "Accept suggested level" })).not.toBeInTheDocument();
    expect(within(card).getByText(/stays until the owner or a manager accepts/)).toBeInTheDocument();
  });

  it("should give the level chart a summary and a table, and show who used the part", async () => {
    serve();
    await open();
    expect(await screen.findByRole("group", { name: /Stock level, last 90 days\. On hand went from 40 to 11, lowest 11\. The reorder level is 10\./ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Which department used it, last 90 days\. Rahul Verma used the most, 30 units\./ })).toBeInTheDocument();
    const detail = screen.getByRole("region", { name: "Details" });
    expect(within(detail).getByText("R1-A2")).toBeInTheDocument();
    expect(within(detail).getByText("Location")).toBeInTheDocument();
  });

  it("should say figures come later when the part has no usage yet", async () => {
    serve({ insight: "missing" });
    await open();
    expect(await screen.findByText(/Usage figures appear after tonight's update/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept suggested level" })).not.toBeInTheDocument();
  });

  it("should show the movement log with before and after, who, and the reference, and keep the tab in the URL", async () => {
    serve();
    await open("admin", "/parts/SP-0003?tab=movements");
    const table = await screen.findByRole("table", { name: "Stock movements" });
    const issued = within(table).getByRole("rowheader", { name: /ago|just now/ , hidden: false });
    expect(issued).toBeInTheDocument();
    expect(within(table).getByText("Issued")).toBeInTheDocument();
    expect(within(table).getByText("Received")).toBeInTheDocument();
    expect(within(table).getByText("minus 5")).toBeInTheDocument();
    expect(within(table).getByText("Sam D'Souza")).toBeInTheDocument();
    expect(within(table).getByText("R-0007 · Press 4")).toBeInTheDocument();
    expect(within(table).getAllByText(/→/)).toHaveLength(2);
    expect(screen.getByText(/can't be edited/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Movements" })).toHaveAttribute("aria-selected", "true");
  });

  it("should switch tabs to requests, purchase history and suppliers", async () => {
    serve();
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Requests" }));
    expect(await screen.findByRole("rowheader", { name: "R-0007" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Purchase history" }));
    const po = await screen.findByRole("rowheader", { name: "PO-0001" });
    expect(within(po.closest("tr")!).getByText("6 days")).toBeInTheDocument();
    expect(within(po.closest("tr")!).getByText("Received")).toBeInTheDocument();
    expect(within(screen.getByRole("rowheader", { name: "PO-0004" }).closest("tr")!).getByText("Ordered")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Suppliers" }));
    const supplier = await screen.findByRole("rowheader", { name: "Bosch India" });
    expect(within(supplier.closest("tr")!).getByText("2")).toBeInTheDocument();
  });

  it("should not show the Requests tab to a storekeeper", async () => {
    serve();
    await open("store");
    expect(screen.queryByRole("tab", { name: "Requests" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Movements" })).toBeInTheDocument();
  });

  it("should say so when the part doesn't exist", async () => {
    server.use(http.get("/api/parts/NOPE", () => failure("Part not found.", 404)));
    signIn("admin");
    renderApp("/parts/NOPE");
    expect(await screen.findByRole("heading", { level: 1, name: "Part not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to parts" })).toBeInTheDocument();
  });
});
