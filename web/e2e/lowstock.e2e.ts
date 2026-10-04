import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
const item = (id: string, status: string, name: string, qty: number): object => ({
  id, sku: `SP-${id}`, partName: name, qty, status, note: id === "1" ? "Customer waiting" : undefined,
  requestedBy: "u1", requestedByName: "Sam Store", onHand: 1, reorderAt: 5, createdAt: ago(25 * 60_000), updatedAt: ago(0),
});

async function serve(page: Page, role: string): Promise<void> {
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 2, outOfStock: 1, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/reorders?status=open", (r) =>
    r.fulfill({ json: ok([item("1", "open", "Brake pad set, front", 12), item("2", "open", "Oil filter", 6)], { page: 1, limit: 2, total: 2 }) }),
  );
  await page.route("**/api/reorders?status=ordered", (r) =>
    r.fulfill({ json: ok([item("3", "ordered", "Fan belt", 4)], { page: 1, limit: 1, total: 1 }) }),
  );
  await page.goto("/low-stock");
  await expect(page.getByRole("heading", { level: 1, name: "Low stock" })).toBeVisible();
  await expect(page.getByText("Brake pad set, front")).toBeVisible();
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

for (const [role, width] of [["admin", 1440], ["store", 1440], ["admin", 390]] as const) {
  test(`should have no axe violations on /low-stock for ${role} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page, role);
    await expect(page.getByRole("region", { name: "On order" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
}
