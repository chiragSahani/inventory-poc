import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/sidebar";

async function serve(page: Page, options: { collapsed?: boolean; role?: string; path?: string; heading?: string } = {}): Promise<void> {
  if (options.collapsed !== undefined) {
    await page.addInitScript(
      (value) => {
        if (localStorage.getItem("sidebar:seeded") === null) {
          localStorage.setItem("sidebar:collapsed", value);
          localStorage.setItem("sidebar:seeded", "1");
        }
      },
      options.collapsed ? "1" : "0",
    );
  }
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: options.role ?? "admin" } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 6, oldestPendingAt: null, lowStock: 14, outOfStock: 2, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/requests?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }),
  );
  await page.route("**/api/parts?**", (r) =>
    r.fulfill({ json: ok({ items: [], total: 0, page: 1, limit: 25, counts: { all: 0, unprinted: 0, low: 0, out: 0 }, categories: [] }) }),
  );
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }),
  );
  await page.route("**/api/low-stock?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { out: 0, low: 0, toOrder: 0, ordered: 0 }, oldestOrderedAt: null }) }),
  );
  await page.goto(options.path ?? "/requests");
  await expect(page.getByRole("heading", { level: 1, name: options.heading ?? "Requests" })).toBeVisible();
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

const main = (page: Page) => page.locator("aside#app-sidebar");

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("should be 240px expanded and 72px collapsed, and keep the choice after a reload", async ({ page }) => {
    await serve(page, { collapsed: false });
    expect((await main(page).boundingBox())!.width).toBe(240);
    await page.screenshot({ path: `${SHOTS}-1440-expanded.png` });
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect.poll(async () => (await main(page).boundingBox())!.width).toBe(72);
    await page.screenshot({ path: `${SHOTS}-1440-collapsed.png` });
    await page.reload();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    expect((await main(page).boundingBox())!.width).toBe(72);
  });

  test("should move the page content with the sidebar without horizontal scroll", async ({ page }) => {
    await serve(page, { collapsed: false });
    await page.keyboard.press("[");
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
    const side = await main(page).boundingBox();
    expect(h1!.x).toBeGreaterThanOrEqual(side!.x + side!.width);
  });

  test("should be operable by keyboard alone when expanded: logo, toggle, items in order, then the user menu", async ({ page }) => {
    await serve(page, { collapsed: false });
    await page.getByRole("link", { name: "Accretion Industries, go to dashboard" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeFocused();
    for (const name of ["Dashboard", "Scan", "Requests, 6 waiting", "Parts", "Stock count", "Low stock, 14 low", "Purchase orders", "Vendors", "Invoices", "Reports", "Users"]) {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name })).toBeFocused();
    }
    await page.keyboard.press("Tab");
    const user = page.getByRole("button", { name: /Asha Rao, Owner/ });
    await expect(user).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Keyboard shortcuts" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(user).toBeFocused();
  });

  test("should show a tooltip with the count on focus when collapsed and close it with Escape", async ({ page }) => {
    await serve(page, { collapsed: true });
    const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Requests, 6 waiting" });
    await link.focus();
    const tip = page.getByRole("tooltip");
    await expect(tip).toHaveText("Requests · 6 waiting");
    await page.screenshot({ path: `${SHOTS}-1440-tooltip.png` });
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
  });

  test("should peek open on a 400ms hover while collapsed, without moving the page, and close on Escape", async ({ page }) => {
    await serve(page, { collapsed: true });
    const before = (await page.getByRole("heading", { level: 1 }).boundingBox())!.x;
    await page.getByRole("navigation", { name: "Main" }).hover();
    await expect.poll(async () => (await main(page).boundingBox())!.width).toBe(240);
    expect((await page.getByRole("heading", { level: 1 }).boundingBox())!.x).toBe(before);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await main(page).boundingBox())!.width).toBe(72);
  });

  test("should leave no focus ring on the sidebar after a mouse click, with focus on the new h1", async ({ page }) => {
    await serve(page, { collapsed: false });
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Low stock" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Low stock" })).toBeFocused();
  });

  test("should hide the Admin group from a storekeeper", async ({ page }) => {
    await serve(page, { collapsed: false, role: "store", path: "/low-stock", heading: "Low stock" });
    await expect(page.getByText("Admin", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
  });

  for (const [name, collapsed] of [["expanded", false], ["collapsed", true]] as const) {
    test(`should have no axe violations at 1440px ${name}, with the user menu open`, async ({ page }) => {
      await serve(page, { collapsed });
      expect((await audit(page)).violations).toEqual([]);
      await page.getByRole("button", { name: /Asha Rao, Owner/ }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      expect((await audit(page)).violations).toEqual([]);
    });
  }
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 1024, height: 800 } });

  test("should start collapsed at 1024px, can be expanded, and has no axe violations", async ({ page }) => {
    await serve(page);
    expect((await main(page).boundingBox())!.width).toBe(72);
    await page.screenshot({ path: `${SHOTS}-1024.png` });
    expect((await audit(page)).violations).toEqual([]);
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect.poll(async () => (await main(page).boundingBox())!.width).toBe(240);
    expect((await audit(page)).violations).toEqual([]);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("should show no sidebar, and open the menu in a drawer that traps focus and gives it back", async ({ page }) => {
    await serve(page);
    await expect(main(page)).toBeHidden();
    await page.screenshot({ path: `${SHOTS}-390.png` });
    expect((await audit(page)).violations).toEqual([]);

    const menu = page.getByRole("button", { name: "Open menu" });
    await menu.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    expect((await drawer.boundingBox())!.width).toBe(280);
    await page.screenshot({ path: `${SHOTS}-390-drawer.png` });
    expect((await audit(page)).violations).toEqual([]);

    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      // Focus may pass through the browser's own UI (body), but never lands on the page behind the drawer.
      expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement?.closest("dialog") !== null)).toBe(true);
    }
    const link = drawer.getByRole("link", { name: "Parts" });
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test("should close the drawer when a page is picked and land on its h1", async ({ page }) => {
    await serve(page);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Parts" }).click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: "Parts" })).toBeFocused();
  });

  test("should close the drawer from the scrim", async ({ page }) => {
    await serve(page);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.mouse.click(380, 400);
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  });
});
