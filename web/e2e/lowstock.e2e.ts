import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
const item = (id: string, name: string, onHand: number, reorderAt: number, extra: object = {}): object => ({
  partId: `SP-${id}`, name, partNo: `PN-${id}`, onHand, reorderAt, suggestedQty: Math.max(1, reorderAt * 2 - onHand), ...extra,
});
const totals = { out: 1, low: 1, toOrder: 2, ordered: 1 };

async function serve(page: Page, role: string): Promise<void> {
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } } } }),
  );
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 2, outOfStock: 1, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/low-stock?status=to-order", (r) =>
    r.fulfill({ json: ok([item("1", "Fan belt", 0, 4), item("2", "Air filter", 3, 5)], { page: 1, limit: 2, total: 2, totals, oldestOrderedAt: ago(3 * 86_400_000) }) }),
  );
  await page.route("**/api/low-stock?status=ordered", (r) =>
    r.fulfill({ json: ok([item("3", "Clutch plate", 1, 4, { orderedQty: 6, orderedAt: ago(3 * 86_400_000) })], { page: 1, limit: 1, total: 1, totals, oldestOrderedAt: ago(3 * 86_400_000) }) }),
  );
  await page.goto("/low-stock");
  await expect(page.getByRole("heading", { level: 1, name: "Low stock" })).toBeVisible();
  await expect(page.getByText("Fan belt").first()).toBeVisible();
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

for (const [role, width] of [["admin", 1440], ["store", 1440], ["admin", 390]] as const) {
  test(`should have no axe violations on /low-stock for ${role} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page, role);
    await expect(page.getByRole("region", { name: "Message to the owner" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
}

test("should have no axe violations on the Ordered tab at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await serve(page, "admin");
  await page.getByRole("tab", { name: /Ordered/ }).click();
  await expect(page.getByText("Clutch plate")).toBeVisible();
  expect((await audit(page)).violations).toEqual([]);
});

test("should put the message panel below the list on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await serve(page, "admin");
  const list = await page.getByRole("list", { name: "Parts to order" }).boundingBox();
  const panel = await page.getByRole("region", { name: "Message to the owner" }).boundingBox();
  expect(panel!.y).toBeGreaterThan(list!.y + list!.height - 1);
});
