import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase5";

const line = (sku: string, name: string, qty: number, receivedQty: number, rate: number, gstRate?: number): object => ({ sku, name, qty, receivedQty, rate, ...(gstRate ? { gstRate } : {}) });
const po = (id: string, status: string, extra: object = {}): object => ({
  id,
  supplierId: "v1",
  supplierName: "Bosch India",
  status,
  overdue: false,
  lines: [line("SP-0001", "Brake pad set, front", 4, status === "partly" ? 1 : 0, 250, 18), line("SP-0002", "Oil filter", 2, 0, 100)],
  totals: { subtotal: 1200, gst: 180, total: 1380 },
  expectedOn: "2026-10-20",
  orderedAt: "2026-10-01T00:00:00.000Z",
  createdAt: "2026-09-30T00:00:00.000Z",
  ...extra,
});
const orders = [po("PO-001", "sent"), po("PO-002", "draft", { expectedOn: undefined }), po("PO-003", "partly", { overdue: true, expectedOn: "2026-09-01" }), po("PO-004", "received")];
const vendor = { id: "v1", name: "Bosch India", contactName: "Ravi Kumar", waPhone: "919876543210", email: "ravi@bosch.example", paymentTerms: "30 days", gstin: "27ABCDE1234F1Z5", leadDays: 5, blacklisted: false, partCount: 2, stats: { openOrders: 2, avgLeadDays: 6.5, onTimePct: 80, spendThisYear: 125000 } };

async function serve(page: Page): Promise<void> {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }));
  await page.route("**/api/dashboard/summary", (r) => r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 2, outOfStock: 1, parts: 14, categories: 3, labelsToPrint: 0, newPartsForLabels: 0 }) }));
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }));
  await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }));
  await page.route("**/api/suppliers?**", (r) => r.fulfill({ json: ok([vendor], { page: 1, limit: 100, total: 1 }) }));
  await page.route("**/api/suppliers/v1/overview", (r) =>
    r.fulfill({
      json: ok({
        supplier: vendor,
        stats: vendor.stats,
        parts: [{ sku: "SP-0001", name: "Brake pad set, front", supplierPartNo: "B-100", lastCost: 250 }],
        orders,
        invoices: [{ id: "i1", number: "INV-77", type: "tax", status: "posted", receivedAt: "2026-09-20T00:00:00.000Z" }],
      }),
    }),
  );
  await page.route("**/api/purchase-orders?**", (r) => r.fulfill({ json: ok(orders, { page: 1, limit: 100, total: 4, totals: { all: 4, draft: 1, sent: 1, partly: 1, received: 1, cancelled: 0, overdue: 1 } }) }));
  await page.route("**/api/purchase-orders/PO-001", (r) => r.fulfill({ json: ok(orders[0]) }));
  await page.route("**/api/purchase-orders/PO-002", (r) => r.fulfill({ json: ok(orders[1]) }));
  await page.route("**/api/purchase-orders/PO-001/share?**", (r) => r.fulfill({ json: ok({ text: "Purchase order PO-001\nTo: Bosch India\n\n1. Brake pad set, front (SP-0001): 4 at Rs 250.00 + 18% GST" }) }));
  await page.route("**/api/invoices/part-options", (r) => r.fulfill({ json: ok([{ id: "SP-0001", name: "Brake pad set, front", partNo: "BP-1" }, { id: "SP-0002", name: "Oil filter", partNo: null }], { page: 1, limit: 2, total: 2 }) }));
  await page.route("**/api/low-stock?**", (r) =>
    r.fulfill({
      json: ok(
        [
          { partId: "SP-0001", name: "Brake pad set, front", partNo: "BP-1", onHand: 0, reorderAt: 6, suggestedQty: 12, supplierId: "v1", supplierName: "Bosch India", price: 250 },
          { partId: "SP-0002", name: "Oil filter", partNo: "OF-2", onHand: 2, reorderAt: 6, suggestedQty: 8 },
        ],
        { page: 1, limit: 2, total: 2, totals: { out: 1, low: 1, toOrder: 2, ordered: 0 }, oldestOrderedAt: null },
      ),
    }),
  );
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) })) }));

const noSideways = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test.describe(`purchasing at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test("should show the orders list with every status, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/purchase-orders");
      await expect(page.getByRole("heading", { level: 1, name: "Purchase orders" })).toBeVisible();
      await expect(page.getByText("Partly received").first()).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-list-${width}.png`, fullPage: true });
    });

    test("should show an order with its lines and actions, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/purchase-orders/PO-001");
      await expect(page.getByRole("heading", { level: 1, name: /PO-001/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "Receive" })).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-detail-${width}.png`, fullPage: true });
      await page.getByRole("button", { name: "Share" }).click();
      await expect(page.getByLabel("Message to the vendor")).toBeVisible();
      await expect(page.getByRole("button", { name: "Copy text" })).toBeEnabled();
      await page.waitForTimeout(400); // the button colour is still easing from its disabled look
      expect((await audit(page)).violations).toEqual([]);
    });

    test("should show the order form, with errors, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/purchase-orders/new");
      await expect(page.getByRole("heading", { level: 1, name: "New purchase order" })).toBeVisible();
      await page.getByRole("button", { name: "Create draft" }).click();
      await expect(page.getByText("Pick the vendor.")).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-form-${width}.png`, fullPage: true });
    });

    test("should show the vendors list with stats and a vendor page, with no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/vendors");
      await expect(page.getByRole("link", { name: "Bosch India" }).first()).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-vendors-${width}.png`, fullPage: true });
      await page.goto("/vendors/v1");
      await expect(page.getByRole("heading", { level: 1, name: /Bosch India/ })).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-vendor-${width}.png`, fullPage: true });
    });

    test("should open Create purchase order from Low stock, with no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/low-stock");
      await page.getByRole("button", { name: "Create purchase order" }).click();
      const dialog = page.getByRole("dialog", { name: "Create purchase orders" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("region", { name: "Order to Bosch India" })).toBeVisible();
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-lowstock-${width}.png` });
    });
  });
}
