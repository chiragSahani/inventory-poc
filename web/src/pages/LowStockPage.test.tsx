import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { signIn } from "../test/parts";
import { ok } from "../test/scan";
import { renderApp } from "../test/utils";
import type { LowStockItem } from "../lib/lowStock";

const item = (partId: string, overrides: Partial<LowStockItem> = {}): LowStockItem => ({
  partId,
  name: `Part ${partId}`,
  partNo: `PN-${partId}`,
  onHand: 2,
  reorderAt: 5,
  suggestedQty: 8,
  ...overrides,
});

const fanBelt = item("SP-1", {
  name: "Fan belt",
  partNo: "FB-220",
  onHand: 0,
  reorderAt: 4,
  suggestedQty: 8,
});
const airFilter = item("SP-2", {
  name: "Air filter",
  partNo: "AF-1",
  onHand: 3,
  reorderAt: 5,
  suggestedQty: 7,
});

function serve(
  toOrder: LowStockItem[],
  ordered: LowStockItem[] = [],
): { orders: unknown[]; asked: string[] } {
  const seen = { orders: [] as unknown[], asked: [] as string[] };
  const totals = {
    out: toOrder.filter((i) => i.onHand <= 0).length,
    low: 0,
    toOrder: toOrder.length,
    ordered: ordered.length,
  };
  totals.low = totals.toOrder - totals.out;
  server.use(
    http.get("/api/dashboard/summary", () =>
      ok({
        pendingRequests: 0,
        oldestPendingAt: null,
        lowStock: 0,
        outOfStock: 0,
        parts: 1,
        categories: 1,
        labelsToPrint: 0,
        newPartsForLabels: 0,
      }),
    ),
    http.get("/api/low-stock", ({ request }) => {
      const status = new URL(request.url).searchParams.get("status") ?? "";
      seen.asked.push(status);
      const items = status === "ordered" ? ordered : toOrder;
      const oldest = ordered.length ? new Date(Date.now() - 3 * 86_400_000).toISOString() : null;
      return ok(items, {
        page: 1,
        limit: items.length,
        total: items.length,
        totals,
        oldestOrderedAt: oldest,
      });
    }),
    http.post("/api/orders", async ({ request }) => {
      const body = (await request.json()) as { items: unknown[] };
      seen.orders.push(body);
      return ok(
        { ordered: body.items.length, message: `${body.items.length} parts marked as ordered.` },
        null,
      );
    }),
  );
  return seen;
}

const writeText = vi.fn<(text: string) => Promise<void>>();
beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
});

function open(role: "admin" | "manager" | "store" = "admin", route = "/low-stock"): void {
  signIn(role);
  renderApp(route);
}

const preview = (): HTMLElement =>
  within(screen.getByRole("region", { name: "Message to the owner" })).getByText(/Accretion|Pick parts/);

describe("low stock page", () => {
  it("should show the counts, put out-of-stock parts first and select them by default", async () => {
    serve([fanBelt, airFilter], [item("SP-9", { orderedQty: 4, orderedAt: new Date().toISOString() })]);
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Low stock" })).toBeInTheDocument();
    expect(await screen.findByText("Order these first")).toBeInTheDocument();
    expect(screen.getByText("Oldest ordered 3 days ago")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /To order/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /Ordered/ })).toHaveTextContent("1");

    expect(screen.getByRole("checkbox", { name: "Select Fan belt" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select Air filter" })).not.toBeChecked();
    expect(screen.getAllByText("Out of stock").length).toBeGreaterThan(0);
  });

  it("should prefill the order quantity with the suggestion and build the message from what is picked", async () => {
    serve([fanBelt, airFilter]);
    open();
    const user = userEvent.setup();
    expect(await screen.findByRole("spinbutton", { name: "Order quantity for Fan belt" })).toHaveValue(8);
    expect(screen.getByRole("spinbutton", { name: "Order quantity for Air filter" })).toHaveValue(7);
    expect(preview().textContent).toBe(
      "Accretion Industries – parts to order (1)\n\n1. Fan belt × 8\n   FB-220",
    );

    await user.click(screen.getByRole("checkbox", { name: "Select Air filter" }));
    const qty = screen.getByRole("spinbutton", { name: "Order quantity for Air filter" });
    await user.clear(qty);
    await user.type(qty, "12");
    expect(preview().textContent).toBe(
      "Accretion Industries – parts to order (2)\n\n1. Fan belt × 8\n   FB-220\n2. Air filter × 12\n   AF-1",
    );
  });

  it("should copy the list and say where to paste it", async () => {
    serve([fanBelt, airFilter]);
    open("store");
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await user.click(await screen.findByRole("button", { name: "Copy list" }));
    expect(writeText).toHaveBeenCalledWith("Accretion Industries – parts to order (1)\n\n1. Fan belt × 8\n   FB-220");
    expect(await screen.findByText("List copied. Paste it in WhatsApp or an email.")).toHaveAttribute("role", "status");
  });

  it("should mark the picked parts as ordered with their quantities", async () => {
    const seen = serve([fanBelt, airFilter]);
    open("manager");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox", { name: "Select all parts" }));
    await user.click(screen.getByRole("button", { name: "Mark as ordered" }));
    await waitFor(() =>
      expect(seen.orders).toEqual([
        {
          items: [
            { partId: "SP-1", qty: 8 },
            { partId: "SP-2", qty: 7 },
          ],
        },
      ]),
    );
    expect(await screen.findByText("2 parts marked as ordered.")).toBeInTheDocument();
  });

  it("should not offer Mark as ordered to the store, who can't order", async () => {
    serve([fanBelt]);
    open("store");
    expect(await screen.findByRole("button", { name: "Copy list" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as ordered" })).not.toBeInTheDocument();
  });

  it("should say nothing needs ordering when every part is above its level", async () => {
    serve([]);
    open();
    expect(await screen.findByRole("heading", { name: "Nothing to order" })).toBeInTheDocument();
    expect(screen.getByText("Every part is above its reorder level.")).toBeInTheDocument();
  });

  it("should open the Ordered tab from the URL and keep the tab in the URL", async () => {
    const seen = serve(
      [fanBelt],
      [item("SP-9", { name: "Clutch plate", orderedQty: 4, orderedAt: new Date().toISOString() })],
    );
    open("admin", "/low-stock?tab=ordered");
    expect(await screen.findByText("Clutch plate")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Ordered/ })).toHaveAttribute("aria-selected", "true");
    expect(seen.asked).toContain("ordered");
  });

  it("should show the error with a retry when the list can't load", async () => {
    server.use(http.get("/api/low-stock", () => failure("Couldn't load low stock.")));
    open();
    expect(await screen.findByText("Couldn't load low stock.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
