import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase8";

const infos = [
  { id: "valuation", title: "Stock valuation", about: "What the stock on the shelf is worth, by part and by category.", group: "Stock", period: false },
  { id: "dead-slow", title: "Dead and slow stock", about: "Parts that are not moving, and the money tied up in them.", group: "Stock", period: false },
  { id: "consumption", title: "Consumption", about: "What was used in a stretch, by part, category, machine or mechanic.", group: "Use", period: true },
  { id: "purchases", title: "Purchase history", about: "Every order placed, what it cost and whether it arrived.", group: "Buying", period: true },
  { id: "movements", title: "Stock movements", about: "The full record of what came in, went out or was changed.", group: "Audit", period: true },
];

const parts = [
  ["SP-0001", "Brake pad set, front", "Brakes", 42, 640],
  ["SP-0002", "Oil filter, heavy duty", "Filters", 118, 210],
  ["SP-0003", "Fan belt, ribbed", "Belts", 24, 380],
  ["SP-0004", "Coolant hose, upper", "Hoses", 9, 450],
  ["SP-0005", "Hydraulic seal kit", "Seals", 0, 1250],
] as const;

const valuation = {
  id: "valuation",
  title: "Stock valuation",
  columns: [
    { key: "sku", label: "Code", type: "text" },
    { key: "name", label: "Part", type: "text" },
    { key: "category", label: "Category", type: "text" },
    { key: "onHand", label: "On hand", type: "int" },
    { key: "unitCost", label: "Average cost", type: "money" },
    { key: "value", label: "Value", type: "money" },
  ],
  rows: parts.map(([sku, name, category, onHand, cost]) => ({ sku, name, category, onHand, unitCost: cost, value: onHand * cost })),
  totals: { name: "Total", onHand: 193, value: 100_000 },
  facts: [
    { label: "Stock value", value: 100_000, type: "money" },
    { label: "Parts in stock", value: 4, type: "int" },
    { label: "Out of stock", value: 1, type: "int" },
  ],
  chart: { kind: "bar", title: "Value by category", unit: "money", points: [{ label: "Brakes", value: 26880 }, { label: "Filters", value: 24780 }, { label: "Belts", value: 9120 }, { label: "Hoses", value: 4050 }] },
  total: 5,
};

const consumption = {
  id: "consumption",
  title: "Consumption",
  period: { from: "2026-10-01", to: "2026-10-05", label: "This month" },
  columns: [
    { key: "sku", label: "Code", type: "text" },
    { key: "name", label: "Part", type: "text" },
    { key: "category", label: "Category", type: "text" },
    { key: "issues", label: "Times issued", type: "int" },
    { key: "units", label: "Units used", type: "int" },
    { key: "value", label: "Value used", type: "money" },
  ],
  rows: parts.slice(0, 4).map(([sku, name, category, , cost], i) => ({ sku, name, category, issues: 6 - i, units: 12 - i * 2, value: (12 - i * 2) * cost })),
  totals: { name: "Total", units: 36, value: 14_000 },
  facts: [
    { label: "Value used", value: 14_000, type: "money" },
    { label: "Units used", value: 36, type: "int" },
    { label: "Against the period before", value: -8.5, type: "pct" },
  ],
  chart: { kind: "bar", title: "Value used, by part", unit: "money", points: parts.slice(0, 4).map(([, name], i) => ({ label: name.split(",")[0], value: 8000 - i * 1500 })) },
  total: 4,
};

async function serve(page: Page, role: "admin" | "manager" = "admin"): Promise<void> {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role } }) }));
  await page.route("**/api/dashboard/summary", (r) => r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 5, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }) }));
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }));
  await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }));
  await page.route("**/api/parts?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 1, total: 0, counts: { all: 0, unprinted: 0, low: 0, out: 0 }, categories: ["Brakes", "Filters"] }) }));
  await page.route("**/api/reports", (r) => r.fulfill({ json: ok(infos) }));
  await page.route("**/api/reports/valuation?**", (r) => r.fulfill({ json: ok(valuation) }));
  await page.route("**/api/reports/valuation", (r) => r.fulfill({ json: ok(valuation) }));
  await page.route("**/api/reports/consumption**", (r) => r.fulfill({ json: ok(consumption) }));
  await page.route("**/api/reports/*/export**", (r) => r.fulfill({ body: "x", contentType: "application/octet-stream" }));
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) })) }));
const noSideways = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test.describe(`reports at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test("should list the reports in groups, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/reports");
      await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Stock valuation/ })).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-hub-${width}.png`, fullPage: true });
    });

    test("should show a stock report with figures, chart and rows, and have no axe violations", async ({ page }) => {
      await serve(page);
      await page.goto("/reports/valuation");
      await expect(page.getByRole("heading", { level: 1, name: "Stock valuation" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Key figures" }).getByText("₹1,00,000")).toBeVisible();
      await expect(page.getByRole("group", { name: /Value by category/ })).toBeVisible();
      await expect(page.getByText("Brake pad set, front").first()).toBeVisible();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-valuation-${width}.png`, fullPage: true });
    });

    test("should show a period report with its pickers and download buttons, and have no axe violations", async ({ page }) => {
      await serve(page, "manager");
      await page.goto("/reports/consumption");
      await expect(page.getByRole("heading", { level: 1, name: "Consumption" })).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Period" })).toBeVisible();
      await page.getByRole("combobox", { name: "Period" }).selectOption("custom");
      await expect(page.getByLabel("From", { exact: true })).toBeVisible();
      await page.getByLabel("From", { exact: true }).fill("2026-04-01");
      await page.getByLabel("To", { exact: true }).fill("2026-04-30");
      await expect(page.getByRole("group", { name: "Download this report" }).getByRole("button", { name: "Excel" })).toBeEnabled();
      expect(await noSideways(page)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-consumption-${width}.png`, fullPage: true });
    });
  });
}

test("should keep Reports from a storekeeper's menu", async ({ page }) => {
  await serve(page, "manager");
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u2", name: "Ravi", role: "store" } }) }));
  await page.goto("/scan");
  await expect(page.getByRole("link", { name: "Reports" })).toHaveCount(0);
});
