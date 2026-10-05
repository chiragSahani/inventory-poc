import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { ok } from "../test/scan";
import { renderApp } from "../test/utils";
import type { InvoiceDetail, InvoiceRow } from "../lib/invoices";

const row = (id: string, overrides: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id,
  supplier: "Bosch India",
  number: `T-${id}`,
  type: "tax",
  receivedAt: "2026-10-04T06:00:00.000Z",
  items: 3,
  amount: 124800,
  status: "to-review",
  ...overrides,
});

const tax = row("1");
const proforma = row("2", { supplier: "Lumax", number: "P-77", type: "proforma", amount: 1250.5 });

interface Options {
  mailbox?: { connected: boolean; lastCheckedAt: string | null };
  totalsAll?: number;
}

function serve(rows: InvoiceRow[], options: Options = {}): string[] {
  const asked: string[] = [];
  const mailbox = options.mailbox ?? { connected: true, lastCheckedAt: new Date(Date.now() - 5 * 60_000).toISOString() };
  server.use(
    http.get("/api/dashboard/summary", () =>
      ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }),
    ),
    http.get("/api/invoices", ({ request }) => {
      const search = new URL(request.url).searchParams;
      asked.push(`?${search}`);
      const type = search.get("type");
      const items = rows.filter((r) => (!type || r.type === type) && (search.get("status") !== "to-review" || r.status === "to-review"));
      const totals = { "to-review": 2, tax: 1, proforma: 1, all: options.totalsAll ?? rows.length };
      return ok(items, { page: 1, limit: items.length, total: items.length, totals, suppliers: ["Bosch India", "Lumax"], mailbox });
    }),
  );
  return asked;
}

function open(route = "/invoices", role: "admin" | "manager" = "admin"): void {
  signIn(role);
  renderApp(route);
}

describe("invoices page", () => {
  it("should list invoices to review with type, amount in rupees and status in words", async () => {
    serve([tax, proforma]);
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Invoices" })).toBeInTheDocument();
    const first = (await screen.findByRole("rowheader", { name: /Bosch India/ })).closest("tr")!;
    expect(within(first).getByText("Tax invoice")).toBeInTheDocument();
    expect(within(first).getByText("₹1,24,800")).toBeInTheDocument();
    expect(within(first).getByText("To review")).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "Review invoice T-1 from Bosch India" })).toBeInTheDocument();
    expect(screen.getByText("₹1,250.5")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /To review/ })).toHaveAttribute("aria-selected", "true");
  });

  it("should ask for one type when its tab is picked and keep it in the URL", async () => {
    const asked = serve([tax, proforma]);
    open();
    await screen.findByRole("rowheader", { name: /Lumax/ });
    await userEvent.click(screen.getByRole("tab", { name: /Proforma/ }));
    await waitFor(() => expect(asked).toContain("?type=proforma"));
    await waitFor(() => expect(screen.queryByRole("rowheader", { name: /Bosch India/ })).not.toBeInTheDocument());
    expect(screen.getByRole("rowheader", { name: /Lumax/ })).toBeInTheDocument();
    expect(screen.getAllByText("Proforma").length).toBeGreaterThan(0);
  });

  it("should open the Tax invoices tab from the URL", async () => {
    const asked = serve([tax, proforma]);
    open("/invoices?tab=tax");
    await screen.findByRole("rowheader", { name: /Bosch India/ });
    expect(asked).toContain("?type=tax");
    expect(screen.queryByRole("rowheader", { name: /Lumax/ })).not.toBeInTheDocument();
  });

  it("should say when the mailbox was checked, and warn with Reconnect when it isn't connected", async () => {
    serve([tax]);
    open();
    expect(await screen.findByText("Mailbox connected · Last checked 5 min ago")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check now" })).toBeInTheDocument();
  });

  it("should show a danger alert with Reconnect when the mailbox is disconnected", async () => {
    serve([tax], { mailbox: { connected: false, lastCheckedAt: null } });
    open();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("isn't connected");
    expect(within(alert).getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
  });

  it("should explain where invoices come from when there are none yet", async () => {
    serve([], { totalsAll: 0 });
    open("/invoices?tab=all");
    expect(await screen.findByRole("heading", { name: "No invoices yet" })).toBeInTheDocument();
    expect(screen.getByText("Invoices sent to the spare parts mailbox appear here within 15 minutes.")).toBeInTheDocument();
  });

  it("should offer View instead of Review to a manager, who can't add stock", async () => {
    serve([tax]);
    open("/invoices", "manager");
    expect(await screen.findByRole("button", { name: "View invoice T-1 from Bosch India" })).toBeInTheDocument();
  });
});

describe("invoice review", () => {
  const detail = (overrides: Partial<InvoiceDetail> = {}): InvoiceDetail => ({
    ...tax,
    lines: [{ description: "Brake pad set", partId: null, qty: 4, rate: 250, taxable: 1000, gst: 0, total: 1000, suggestion: null }],
    totals: { taxable: 1000, gst: 0, total: 1000 },
    poId: null,
    orders: [],
    flags: [],
    file: null,
    replacedBy: null,
    proformas: [{ id: "p9", number: "P-9", receivedAt: "2026-09-30T06:00:00.000Z" }],
    ...overrides,
  });

  function serveDetail(d: InvoiceDetail): unknown[] {
    const applied: unknown[] = [];
    serve([tax]);
    server.use(
      http.get("/api/invoices/part-options", () => ok([{ id: "SP-1", name: "Brake pad set", partNo: "BP-1" }], { page: 1, limit: 1, total: 1 })),
      http.get("/api/invoices/:id", () => ok(d)),
      http.post("/api/invoices/:id/apply", async ({ request }) => {
        applied.push(await request.json());
        return HttpResponse.json({ success: true, data: { invoice: { ...d, status: "added" }, message: "1 item added to stock." }, error: null, meta: null });
      }),
    );
    return applied;
  }

  it("should need a part on each line, then add the lines to stock and link the proforma", async () => {
    const applied = serveDetail(detail());
    open("/invoices/1");
    const user = userEvent.setup();
    expect(await screen.findByRole("heading", { level: 1, name: "Invoice T-1" })).toBeInTheDocument();
    expect(screen.getByText("The original file isn't available for this invoice.")).toBeInTheDocument();
    const add = await screen.findByRole("button", { name: "Add 1 item to stock" });
    await user.click(add);
    expect(await screen.findByText("Pick the part this line is for.")).toBeInTheDocument();
    expect(applied).toEqual([]);

    await user.selectOptions(screen.getByLabelText("Part"), "SP-1");
    await user.selectOptions(screen.getByLabelText("Replaces proforma"), "p9");
    await user.click(add);
    await waitFor(() =>
      expect(applied).toEqual([{ lines: [{ description: "Brake pad set", partId: "SP-1", qty: 4, rate: 250 }], replaces: "p9" }]),
    );
    expect(await screen.findByText("1 item added to stock.")).toBeInTheDocument();
  });

  it("should save a proforma without asking for parts", async () => {
    const applied = serveDetail(detail({ type: "proforma", proformas: [] }));
    open("/invoices/1");
    await userEvent.click(await screen.findByRole("button", { name: "Save as proforma" }));
    await waitFor(() => expect(applied).toHaveLength(1));
  });

  it("should show the guess for a line, keep its confidence when used, and send HSN, GST and the order", async () => {
    const d = detail({
      proformas: [],
      lines: [{ description: "BP-1 pad kit", partId: null, qty: 4, rate: 250, taxable: 1000, gst: 0, total: 1000, suggestion: { partId: "SP-1", name: "Brake pad set", confidence: 95 } }],
      orders: [{ id: "PO-001", status: "ordered", expectedOn: "2026-10-20", total: 1380 }],
    });
    const applied = serveDetail(d);
    server.use(http.post("/api/invoices/:id/check", () => ok({ flags: [] })));
    open("/invoices/1");
    const user = userEvent.setup();
    expect(await screen.findByText("Looks like Brake pad set · 95% sure")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use Brake pad set for line 1" }));
    expect(screen.getByText("Matched 95%")).toBeInTheDocument();
    await user.type(screen.getByLabelText("HSN code"), "8708");
    await user.selectOptions(screen.getByLabelText("GST"), "18");
    expect(screen.getAllByText("₹180").length).toBeGreaterThan(0);
    expect(screen.getByText("Invoice total").nextSibling).toHaveTextContent("₹1,180");
    await user.selectOptions(screen.getByLabelText("Purchase order"), "PO-001");
    await user.click(screen.getByRole("button", { name: "Add 1 item to stock" }));
    await waitFor(() =>
      expect(applied).toEqual([{ lines: [{ description: "BP-1 pad kit", partId: "SP-1", qty: 4, rate: 250, hsn: "8708", gstRate: 18, confidence: 95 }], poId: "PO-001" }]),
    );
  });

  it("should drop the confidence when the person picks the part themselves", async () => {
    const applied = serveDetail(detail({ proformas: [], lines: [{ description: "Pad", partId: null, qty: 1, rate: null, taxable: 0, gst: 0, total: 0, suggestion: { partId: "SP-1", name: "Brake pad set", confidence: 60 } }] }));
    server.use(http.post("/api/invoices/:id/check", () => ok({ flags: [] })));
    open("/invoices/1");
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Part"), "SP-1");
    expect(screen.getByText("Matched by you")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add 1 item to stock" }));
    await waitFor(() => expect(applied).toEqual([{ lines: [{ description: "Pad", partId: "SP-1", qty: 1, rate: null }] }]));
  });

  it("should show a mismatch beside the line it is about, after a short pause", async () => {
    serveDetail(detail({ proformas: [], lines: [{ description: "Brake pad set", partId: "SP-1", qty: 6, rate: 300, taxable: 1800, gst: 0, total: 1800, suggestion: null }] }));
    server.use(
      http.post("/api/invoices/:id/check", () =>
        ok({ flags: [{ kind: "qty-vs-po", line: 0, message: "Brake pad set: the invoice has 6, the order has 4." }, { kind: "duplicate", message: "An invoice with this number from this supplier is already in the system." }] }),
      ),
    );
    open("/invoices/1");
    expect(await screen.findByText("Brake pad set: the invoice has 6, the order has 4.")).toBeInTheDocument();
    expect(screen.getByText("An invoice with this number from this supplier is already in the system.")).toBeInTheDocument();
  });

  it("should show a manager the lines with HSN, GST and amounts, the order link and the flags", async () => {
    serveDetail(
      detail({
        poId: "PO-001",
        flags: [{ kind: "rate-vs-cost", line: 0, message: "Brake pad set: the rate is up 20% on the last cost (250)." }],
        lines: [{ description: "Brake pad set", partId: "SP-1", qty: 4, rate: 300, hsn: "8708", gstRate: 18, confidence: 82, taxable: 1200, gst: 216, total: 1416, suggestion: null }],
        totals: { taxable: 1200, gst: 216, total: 1416 },
      }),
    );
    open("/invoices/1", "manager");
    expect(await screen.findByRole("link", { name: "Order PO-001" })).toHaveAttribute("href", "/purchase-orders/PO-001");
    const table = await screen.findByRole("table", { name: "Invoice lines" });
    expect(within(table).getByText("HSN 8708")).toBeInTheDocument();
    expect(within(table).getByText("18%")).toBeInTheDocument();
    expect(within(table).getByText("Matched 82%")).toBeInTheDocument();
    expect(within(table).getByText("₹1,416")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Things to check" })).toHaveTextContent("up 20%");
  });
});
