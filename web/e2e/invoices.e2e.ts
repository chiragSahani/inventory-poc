import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const row = (id: string, supplier: string, type: string, status: string, amount: number): object => ({
  id, supplier, number: `INV-${id}`, type, receivedAt: "2026-10-03T06:00:00.000Z", items: 3, amount, status,
});
const rows = [
  row("1", "Bosch India", "tax", "to-review", 124800),
  row("2", "Lumax", "proforma", "to-review", 1250.5),
  row("3", "Minda", "tax", "added", 8900),
];

async function serve(page: Page, connected = true): Promise<void> {
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({
      json: ok(rows, {
        page: 1, limit: 3, total: 3,
        totals: { "to-review": 2, tax: 2, proforma: 1, all: 3 },
        suppliers: ["Bosch India", "Lumax", "Minda"],
        mailbox: { connected, lastCheckedAt: connected ? new Date(Date.now() - 5 * 60_000).toISOString() : null },
      }),
    }),
  );
  await page.goto("/invoices?tab=all");
  await expect(page.getByRole("heading", { level: 1, name: "Invoices" })).toBeVisible();
  await expect(page.getByText("INV-1")).toBeVisible();
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

for (const width of [1440, 390]) {
  test(`should have no axe violations on /invoices at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    expect((await audit(page)).violations).toEqual([]);
  });

  test(`should have no axe violations with the mailbox disconnected and the upload dialog open at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page, false);
    await page.getByRole("button", { name: "Upload invoice" }).click();
    await expect(page.getByRole("dialog", { name: "Upload invoice" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
}
