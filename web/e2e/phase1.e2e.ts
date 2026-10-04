import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase1";

async function serve(page: Page, path = "/requests", heading = "Requests"): Promise<void> {
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 6, oldestPendingAt: null, lowStock: 14, outOfStock: 2, parts: 120, categories: 8, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 3, tax: 2, proforma: 1, all: 4 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }),
  );
  await page.route("**/api/requests?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }),
  );
  await page.route("**/api/parts?**", (r) =>
    r.fulfill({
      json: ok({ items: [{ sku: "SP-0001", name: "Brake pad set, front", partNo: "BP-F-220", onHand: 0, minStock: 6 }], total: 1, page: 1, limit: 5, counts: { all: 1, unprinted: 0, low: 0, out: 1 }, categories: [] }),
    }),
  );
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

async function audit(page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return { violations: result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n")[1] ?? ""}`) })) };
}

for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
  test.describe(`shell at ${name}px`, () => {
    test.use({ viewport: size });

    test("should show the shell, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.screenshot({ path: `${SHOTS}-shell-${name}.png` });
      expect((await audit(page)).violations).toEqual([]);
    });

    test("should open the command palette from the search field and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.getByRole("button", { name: /Search/ }).click();
      const dialog = page.getByRole("dialog", { name: "Search and commands" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("combobox").fill("brake");
      await expect(dialog.getByRole("option", { name: /Brake pad set, front/ })).toBeVisible();
      await page.screenshot({ path: `${SHOTS}-palette-${name}.png` });
      expect((await audit(page)).violations).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    });

    test("should show notifications with a link to the work, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.getByRole("button", { name: "Notifications, 4 new" }).click();
      const panel = page.getByRole("region", { name: "Notifications" });
      await expect(panel.getByRole("link", { name: "2 parts are out of stock" })).toBeVisible();
      await page.screenshot({ path: `${SHOTS}-notifications-${name}.png` });
      expect((await audit(page)).violations).toEqual([]);
    });

    test("should render the chart wrappers, switch one to a table, and have no axe violations", async ({ page }) => {
      await serve(page, "/dev/charts", "Chart preview");
      await expect(page.getByRole("group", { name: /Consumption by category/ })).toBeVisible();
      await page.waitForSelector(".recharts-bar-rectangle");
      await page.screenshot({ path: `${SHOTS}-charts-${name}.png`, fullPage: true });
      expect((await audit(page)).violations).toEqual([]);
      await page.getByRole("button", { name: "View as table" }).first().click();
      await expect(page.getByRole("rowheader", { name: "Brakes" }).first()).toBeVisible();
      expect((await audit(page)).violations).toEqual([]);
    });
  });
}

test.describe("desktop shell", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("should open the palette with Ctrl+K from anywhere and the New menu should list actions", async ({ page }) => {
    await serve(page);
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Search and commands" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "New", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Part", exact: true })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Invoice" })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}-new-menu-1440.png` });
  });

  test("should show the invoices count in the sidebar, read as 'to review'", async ({ page }) => {
    await serve(page);
    await expect(page.getByRole("link", { name: "Invoices, 3 to review" })).toBeVisible();
  });
});
