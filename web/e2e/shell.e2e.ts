import { expect, test, type Page } from "@playwright/test";

async function serve(page: Page): Promise<void> {
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } } } }),
  );
  await page.route("**/api/suppliers?**", (r) => r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 100, total: 0 } } }));
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: { success: true, data: { accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }, error: null, meta: null } }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: { success: true, data: { pendingRequests: 2, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }, error: null, meta: null } }),
  );
  await page.route("**/api/requests?**", (r) =>
    r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] } } }),
  );
  await page.route("**/api/parts?**", (r) =>
    r.fulfill({ json: { success: true, data: { items: [], total: 0, page: 1, limit: 25, counts: { all: 0, unprinted: 0, low: 0, out: 0 }, categories: [] }, error: null, meta: null } }),
  );
  await page.goto("/parts");
  await expect(page.getByRole("heading", { level: 1, name: "Parts" })).toBeVisible();
}

const sidebarOutline = (page: Page): Promise<string[]> =>
  page.locator('nav[aria-label="Main"] a').evaluateAll((links) => links.map((l) => getComputedStyle(l).outlineStyle));

test.use({ viewport: { width: 1440, height: 900 } });

test("should leave no focus ring on the sidebar after a mouse click, and focus the new h1", async ({ page }) => {
  await serve(page);
  await page.locator('nav[aria-label="Main"]').getByRole("link", { name: "Requests" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Requests" })).toBeFocused();
  expect(await sidebarOutline(page)).toEqual(Array(await page.locator('nav[aria-label="Main"] a').count()).fill("none"));
  await expect(page.getByRole("heading", { level: 1, name: "Requests" })).toHaveCSS("outline-style", "none");
});

test("should not leave a ring behind after a keyboard activation either", async ({ page }) => {
  await serve(page);
  const link = page.locator('nav[aria-label="Main"]').getByRole("link", { name: "Requests" });
  await link.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Requests" })).toBeFocused();
  await expect(link).not.toBeFocused();
  expect(await sidebarOutline(page)).toEqual(Array(await page.locator('nav[aria-label="Main"] a').count()).fill("none"));
  await expect(page).toHaveTitle("Requests · Accretion Industries");
});

test("should keep the ring for keyboard users while they move through the sidebar", async ({ page }) => {
  await serve(page);
  const link = page.locator('nav[aria-label="Main"]').getByRole("link", { name: "Parts" });
  await link.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(link).toHaveCSS("outline-style", "solid");
});
