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
    lines: [{ description: "Brake pad set", partId: null, qty: 4, rate: 250 }],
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
});
