import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase6";

const detail = (role: "admin" | "manager"): object => ({
  id: "inv1",
  supplier: "Bosch India",
  number: "T-77",
  type: "tax",
  receivedAt: "2026-10-03T06:00:00.000Z",
  items: 2,
  amount: 1800,
  status: "to-review",
  lines: [
    { description: "BP2210 Pad kit (Bosch)", partId: null, qty: 6, rate: 300, hsn: "8708", gstRate: 18, confidence: null, taxable: 1800, gst: 324, total: 2124, suggestion: { partId: "SP-0001", name: "Brake pad set, front", confidence: 95 } },
    { description: "Oil filter element", partId: "SP-0002", qty: 2, rate: 100, hsn: "8421", gstRate: 18, confidence: 82, taxable: 200, gst: 36, total: 236, suggestion: null },
  ],
  totals: { taxable: 2000, gst: 360, total: 2360 },
  poIds: role === "manager" ? ["PO-001"] : [],
  orders: [{ id: "PO-001", status: "ordered", expectedOn: "2026-10-20", total: 1380 }],
  flags: [{ kind: "qty-vs-po", line: 0, message: "Brake pad set, front: the invoice has 6, the order has 4." }],
  file: null,
  replacedBy: null,
  proformas: [],
});

async function serve(page: Page, role: "admin" | "manager"): Promise<void> {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role } }) }));
  await page.route("**/api/dashboard/summary", (r) => r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }) }));
  await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }));
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 1, tax: 1, proforma: 0, all: 1 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }));
  await page.route("**/api/invoices/part-options", (r) => r.fulfill({ json: ok([{ id: "SP-0001", name: "Brake pad set, front", partNo: "BP-2210" }, { id: "SP-0002", name: "Oil filter", partNo: null }], { page: 1, limit: 2, total: 2 }) }));
  await page.route("**/api/invoices/inv1/check", (r) => r.fulfill({ json: ok({ flags: (detail(role) as { flags: unknown[] }).flags }) }));
  await page.route("**/api/invoices/inv1", (r) => r.fulfill({ json: ok(detail(role)) }));
  await page.route("**/api/parts/SP-0002", (r) => r.fulfill({ json: ok({ sku: "SP-0002", name: "Oil filter", onHand: 3 }) }));
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) })) }));

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test.describe(`invoice review at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test("should show the editor with a guess, amounts and a mismatch, and have no axe violations", async ({ page }) => {
      await serve(page, "admin");
      await page.goto("/invoices/inv1");
      await expect(page.getByRole("heading", { level: 1, name: "Invoice T-77" })).toBeVisible();
      await expect(page.getByText("Looks like Brake pad set, front · 95% sure")).toBeVisible();
      await expect(page.getByText("Brake pad set, front: the invoice has 6, the order has 4.")).toBeVisible();
      await page.getByRole("button", { name: "Use Brake pad set, front for line 1" }).click();
      await expect(page.getByText("Matched 95%")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-review-${width}.png`, fullPage: true });
    });

    test("should show a manager the lines read-only with the order link, and have no axe violations", async ({ page }) => {
      await serve(page, "manager");
      await page.goto("/invoices/inv1");
      await expect(page.getByRole("link", { name: "Order PO-001" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Things to check" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-readonly-${width}.png`, fullPage: true });
    });
  });
}
