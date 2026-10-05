import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase7";

const line = (sku: string, name: string, over: object = {}): object => ({ sku, name, rack: "R1", bin: "B2", counted: null, ...over });
const open = {
  id: "CNT-001",
  name: "Location R1 · 5 Oct",
  scope: { type: "location", value: "R1" },
  status: "open",
  createdAt: "2026-10-05T06:00:00.000Z",
  lineCount: 4,
  countedCount: 2,
  accuracyPct: null,
  lines: [
    line("SP-0001", "Brake pad set, front", { counted: 8, expected: 10, variance: -2, valueDelta: -100 }),
    line("SP-0002", "Oil filter", { counted: 4, expected: 4, variance: 0, valueDelta: 0 }),
    line("SP-0003", "Fan belt"),
    line("SP-0004", "Coolant hose"),
  ],
};
const review = { ...open, status: "review" };

async function serve(page: Page, role: "admin" | "store" = "admin"): Promise<void> {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role } }) }));
  await page.route("**/api/dashboard/summary", (r) => r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 4, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }) }));
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }));
  await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }));
  await page.route("**/api/parts?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 1, total: 0, counts: { all: 0, unprinted: 0, low: 0, out: 0 }, categories: ["Brakes"] }) }));
  await page.route("**/api/stock-counts", (r) =>
    r.fulfill({
      json: ok(
        [
          { ...open, lines: undefined },
          { ...open, id: "CNT-000", name: "Class A parts · 12 Sep", status: "approved", countedCount: 20, lineCount: 20, accuracyPct: 95, lines: undefined },
        ],
        { page: 1, limit: 2, total: 2, due: [{ abc: "A", cadenceDays: 30, lastCountAt: "2026-08-01T00:00:00.000Z", due: true }, { abc: "B", cadenceDays: 90, lastCountAt: null, due: false }, { abc: "C", cadenceDays: 182, lastCountAt: null, due: false }] },
      ),
    }),
  );
  await page.route("**/api/stock-counts/CNT-001", (r) => r.fulfill({ json: ok(open) }));
  await page.route("**/api/stock-counts/CNT-002", (r) => r.fulfill({ json: ok(review) }));
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) })) }));
const noSideways = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test.describe(`stock count at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test("should show the list with a due prompt, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/stock-counts");
      await expect(page.getByRole("heading", { level: 1, name: "Stock count" })).toBeVisible();
      await expect(page.getByText("Class A parts are due for a count.")).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-list-${width}.png`, fullPage: true });
    });

    test("should count a part with a big stepper, and have no axe violations", async ({ page }) => {
      await serve(page, "store");
      await page.goto("/stock-counts/CNT-001");
      await expect(page.getByRole("heading", { level: 1, name: /Location R1/ })).toBeVisible();
      await page.getByRole("button", { name: /Fan belt/ }).click();
      await expect(page.getByRole("textbox", { name: "How many are there?" })).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      const save = await page.getByRole("button", { name: "Save count" }).boundingBox();
      expect(save?.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: `${SHOTS}-count-${width}.png`, fullPage: true });
    });

    test("should show the review with differences in quantity and rupees, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/stock-counts/CNT-002");
      await expect(page.getByRole("table", { name: "Counted parts" }).or(page.getByRole("list", { name: "Counted parts" }))).toBeVisible();
      await expect(page.getByRole("button", { name: "Approve changes" })).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-review-${width}.png`, fullPage: true });
    });
  });
}
