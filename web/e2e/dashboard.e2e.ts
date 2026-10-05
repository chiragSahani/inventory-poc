import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { dashboardFixture } from "./fixtures";

const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const page1 = (total: number): object => ({ page: 1, limit: 4, total });

const summary = {
  pendingRequests: 2,
  oldestPendingAt: ago(3 * 3_600_000),
  lowStock: 3,
  outOfStock: 1,
  parts: 1248,
  categories: 12,
  labelsToPrint: 5,
  newPartsForLabels: 4,
};
const requests = [
  { id: "R-1", sku: "SP-1", partName: "Brake pad set, front", mechanic: "Rahul Verma", qty: 2, createdAt: ago(25 * 60_000), approvedBy: [] },
  { id: "R-2", sku: "SP-2", partName: "Oil filter", mechanic: "Meera Nair", qty: 1, createdAt: ago(2 * 3_600_000), approvedBy: [] },
];
const low = [
  { sku: "SP-9", name: "Fan belt", onHand: 0, reorderAt: 4 },
  { sku: "SP-8", name: "Spark plug", onHand: 2, reorderAt: 10 },
];
const moves = [
  { id: "m1", kind: "issued", sku: "SP-2", partName: "Oil filter", who: "Rahul Verma", qty: 2, at: ago(60_000) },
  { id: "m2", kind: "received", sku: "SP-8", partName: "Spark plug", who: "Asha", qty: 24, at: ago(3_600_000) },
];
const invoices = [
  { id: "i1", supplier: "Bosch India", number: "INV-2041", at: ago(2 * 3_600_000), kind: "proforma" },
  { id: "i2", supplier: "Gates", number: "GT-77", at: ago(5 * 3_600_000), kind: "tax" },
];

async function signInAndServe(page: Page, data: { summary?: object; empty?: boolean } = {}): Promise<void> {
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) => r.fulfill({ json: ok(data.summary ?? summary) }));
  await page.route("**/api/stock-counts/summary", (r) => r.fulfill({ json: ok({ lastCountAt: null, accuracyPct: null, open: 0 }) }));
  await page.route("**/api/insights/dashboard?**", (r) => r.fulfill({ json: ok(dashboardFixture) }));
  await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok(requests, page1(2)) }));
  await page.route("**/api/stock/low?**", (r) => r.fulfill({ json: ok(low, page1(3)) }));
  await page.route("**/api/movements?**", (r) => r.fulfill({ json: ok(moves, page1(2)) }));
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: ok(invoices, page1(2)) }));
  await page.route("**/api/requests/R-1/approve", (r) =>
    r.fulfill({ json: ok({ id: "R-1", status: "approved", outcome: "approved", message: "Approved" }) }),
  );
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  if (!data.empty) {
    await expect(page.getByText("Brake pad set, front").first()).toBeVisible();
    // The charts load on demand and move things when they arrive; wait so Tab order is settled.
    await page.waitForSelector(".recharts-bar-rectangle");
    await page.waitForSelector("svg circle", { state: "attached" });
  }
}

async function tabTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 90; i += 1) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    if ((await focused.getAttribute("aria-label")) === name || ((await focused.evaluate((el) => el.textContent)) ?? "").trim() === name) return;
  }
  throw new Error(`Never reached "${name}" with Tab`);
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: unknown[] }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

test.describe("dashboard accessibility", () => {
  test("should have no axe violations on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAndServe(page);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAndServe(page);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations in the empty-store state", async ({ page }) => {
    await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok([], page1(0)) }));
    await signInAndServe(page, { empty: true, summary: { ...summary, parts: 0, pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, labelsToPrint: 0, newPartsForLabels: 0 } });
    await expect(page.getByRole("heading", { name: "Your parts list is empty" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
});

test.describe("dashboard keyboard flow", () => {
  test("should start with the skip link and move focus to main", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAndServe(page);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test("should approve a request and undo it using only the keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAndServe(page);
    await tabTo(page, "Approve Brake pad set, front for Rahul Verma");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Approved", { exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Approved. Stock updated.");
    await expect(page.getByText("Welcome back, Asha. 1 request is waiting for you.")).toBeVisible();
    await tabTo(page, "Undo");
    await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  });

  test("should trap focus in the decline dialog, close on Escape and return focus to Decline", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAndServe(page);
    await tabTo(page, "Decline Brake pad set, front for Rahul Verma");
    const trigger = page.locator(":focus");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Decline this request?" });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.matches(":modal"))).toBe(true);
    // A modal dialog makes the page inert: Tab stays in the dialog (or leaves to the browser, so body).
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      const inside = await dialog.evaluate((d) => d.contains(document.activeElement) || document.activeElement === document.body);
      expect(inside).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});
