import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { dashboardFixture, historyFixture, insightFixture, movesFixture, partFixture, purchasesFixture } from "./fixtures";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase3";
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

async function serve(page: Page): Promise<void> {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }));
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 2, oldestPendingAt: ago(3 * 3_600_000), lowStock: 7, outOfStock: 2, parts: 14, categories: 8, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 3, tax: 2, proforma: 1, all: 4 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }),
  );
  await page.route("**/api/requests?**", (r) =>
    r.fulfill({
      json: ok(
        [
          { id: "R-0007", sku: "SP-0003", partName: "Oil filter", mechanic: "Rahul Verma", qty: 5, createdAt: ago(25 * 60_000), approvedBy: [], status: "pending", onHand: 4, reorderAt: 10, onOrder: false, requestedById: "u9" },
          { id: "R-0008", sku: "SP-0002", partName: "Brake pad set, rear", mechanic: "Imran Sheikh", qty: 2, createdAt: ago(2 * 3_600_000), approvedBy: [], status: "pending", onHand: 3, reorderAt: 6, onOrder: false, requestedById: "u8" },
        ],
        { page: 1, limit: 25, total: 2, totals: { pending: 2, approved: 0, declined: 0, all: 2 }, mechanics: [] },
      ),
    }),
  );
  await page.route("**/api/stock-counts/summary", (r) => r.fulfill({ json: ok({ lastCountAt: null, accuracyPct: null, open: 0 }) }));
  await page.route("**/api/insights/dashboard?**", (r) => r.fulfill({ json: ok(dashboardFixture) }));
  await page.route("**/api/parts/SP-0003", (r) => r.fulfill({ json: ok(partFixture) }));
  await page.route("**/api/parts/SP-0003/qr.svg", (r) => r.fulfill({ contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><rect width='10' height='10' fill='#111'/></svg>" }));
  await page.route("**/api/insights/parts/SP-0003", (r) => r.fulfill({ json: ok(insightFixture) }));
  await page.route("**/api/insights/parts/SP-0003/history", (r) => r.fulfill({ json: ok(historyFixture) }));
  await page.route("**/api/insights/parts/SP-0003/purchases", (r) => r.fulfill({ json: ok(purchasesFixture, { page: 1, limit: 2, total: 2 }) }));
  await page.route("**/api/parts/SP-0003/moves?**", (r) => r.fulfill({ json: ok(movesFixture, { page: 1, limit: 25, total: 3 }) }));
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n")[1] ?? ""}`) })) }));

for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
  test.describe(`dashboard at ${name}px`, () => {
    test.use({ viewport: size });

    test("should show the overview and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/dashboard");
      await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
      await expect(page.getByRole("group", { name: /Consumption by category/ })).toBeVisible();
      await page.waitForSelector(".recharts-bar-rectangle");
      await expect(page.getByRole("link", { name: /Stock value/ })).toContainText("₹17.4L");
      await page.screenshot({ path: `${SHOTS}-dashboard-${name}.png`, fullPage: true });
      expect((await audit(page)).violations).toEqual([]);
    });

    test("should have no axe violations with the filter open and the chart as a table", async ({ page }) => {
      await serve(page);
      await page.goto("/dashboard");
      await expect(page.getByRole("group", { name: /Consumption by category/ })).toBeVisible();
      await page.getByRole("button", { name: "Filter", exact: true }).click();
      await page.getByLabel("Category", { exact: true }).selectOption("Brakes");
      await expect(page.getByRole("button", { name: "Remove filter Category: Brakes" })).toBeVisible();
      await page.getByRole("button", { name: "View as table" }).first().click();
      await expect(page.getByRole("rowheader", { name: "Brakes" })).toBeVisible();
      expect((await audit(page)).violations).toEqual([]);
    });
  });

  test.describe(`part detail at ${name}px`, () => {
    test.use({ viewport: size });

    test("should show the overview and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/parts/SP-0003");
      await expect(page.getByRole("heading", { level: 1, name: "Oil filter" })).toBeVisible();
      await expect(page.getByRole("group", { name: /Stock level, last 90 days/ })).toBeVisible();
      await page.waitForSelector("svg circle", { state: "attached" });
      await page.screenshot({ path: `${SHOTS}-part-${name}.png`, fullPage: true });
      expect((await audit(page)).violations).toEqual([]);
    });

    for (const tab of ["Movements", "Requests", "Purchase history", "Suppliers"]) {
      test(`should have no axe violations on the ${tab} tab`, async ({ page }) => {
        await serve(page);
        await page.goto("/parts/SP-0003");
        await page.getByRole("tab", { name: tab }).click();
        await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("tabpanel").locator("table, ul[aria-label]").first()).toBeVisible();
        if (tab === "Movements") await page.screenshot({ path: `${SHOTS}-movements-${name}.png`, fullPage: true });
        expect((await audit(page)).violations).toEqual([]);
      });
    }
  });
}

test.describe("keyboard", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("should explain a days-of-cover figure on keyboard focus and close it with Escape", async ({ page }) => {
    await serve(page);
    await page.goto("/dashboard");
    const note = page.getByRole("region", { name: "Runs out soonest" }).getByLabel(/~2 days\. Using about 2\.4 a day/);
    await note.focus();
    await expect(page.getByRole("tooltip")).toContainText("the supplier usually delivers in 6 days");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  });

  test("should keep the period and filters in the URL", async ({ page }) => {
    await serve(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: /Stock value/ })).toBeVisible();
    await page.getByLabel("Period").selectOption("quarter");
    await expect(page).toHaveURL(/period=quarter/);
  });
});
