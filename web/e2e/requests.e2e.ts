import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ago = (m: number): string => new Date(Date.now() - m * 60_000).toISOString();
const row = (id: string, o: object = {}): object => ({
  id, sku: `SP-${id}`, partName: "Brake pad set, front", mechanic: "Rahul Verma", qty: 2, createdAt: ago(120), approvedBy: [],
  status: "pending", onHand: 10, reorderAt: 4, onOrder: false, requestedById: "u-store", ...o,
});
const pending = [
  row("1"),
  row("2", { partName: "Hydraulic hose 3/8 in", mechanic: "Imran Khan", qty: 6, onHand: 5, createdAt: ago(30 * 60) }),
  row("3", { partName: "Fuel injector seal kit", onHand: 0 }),
];
const approved = [row("9", { status: "approved", handledBy: "Asha Rao", handledById: "u1", handledAt: ago(600), createdAt: ago(900) })];
const meta = (items: object[], extra: object = {}): object => ({
  page: 1, limit: 25, total: items.length, totals: { pending: 3, approved: 1, declined: 0, all: 4 }, mechanics: ["Imran Khan", "Rahul Verma"], ...extra,
});

async function serve(page: Page): Promise<string[]> {
  const posts: string[] = [];
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } } } }),
  );
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: { success: true, data: { accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }, error: null, meta: null } }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: { success: true, data: { pendingRequests: 3, oldestPendingAt: ago(30 * 60), lowStock: 1, outOfStock: 1, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }, error: null, meta: null } }),
  );
  await page.route("**/api/requests?**", (r) => {
    const items = new URL(r.request().url()).searchParams.get("status") === "approved" ? approved : pending;
    return r.fulfill({ json: { success: true, data: items, error: null, meta: meta(items) } });
  });
  await page.route("**/api/requests/*/approve", (r) => {
    posts.push("approve");
    return r.fulfill({ json: { success: true, data: { id: "1", status: "approved", outcome: "approved", message: "ok" }, error: null, meta: null } });
  });
  await page.route("**/api/requests/*/decline", (r) => {
    posts.push("decline");
    return r.fulfill({ json: { success: true, data: { id: "1", status: "rejected", outcome: "rejected", message: "ok" }, error: null, meta: null } });
  });
  return posts;
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

test.use({ viewport: { width: 1440, height: 900 } });

test("should have no axe violations on /requests, on the Pending and Approved tabs", async ({ page }) => {
  await serve(page);
  await page.goto("/requests");
  await expect(page.getByRole("table", { name: "Pending requests" })).toBeVisible();
  expect((await audit(page)).violations).toEqual([]);
  await page.getByRole("checkbox", { name: "Select all requests on this page" }).check();
  await expect(page.getByText("3 selected")).toBeVisible();
  expect((await audit(page)).violations).toEqual([]);
  await page.getByRole("tab", { name: /Approved/ }).click();
  await expect(page.getByRole("table", { name: "Approved requests" })).toBeVisible();
  expect((await audit(page)).violations).toEqual([]);
});

test("should keep the row buttons at 36px and on one line each", async ({ page }) => {
  await serve(page);
  await page.goto("/requests");
  const approve = page.getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" });
  const decline = page.getByRole("button", { name: "Decline Brake pad set, front for Rahul Verma" });
  const [a, d] = await Promise.all([approve.boundingBox(), decline.boundingBox()]);
  expect(a && a.height).toBeGreaterThanOrEqual(36);
  expect(a && d && Math.abs(a.y - d.y) < 2).toBe(true);
});

test("should approve and decline with the keyboard only, and focus / for search", async ({ page }) => {
  const posts = await serve(page);
  await page.goto("/requests");
  await expect(page.getByRole("table", { name: "Pending requests" })).toBeVisible();

  await page.locator("body").press("/");
  await expect(page.getByRole("searchbox")).toBeFocused();

  const approve = page.getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" });
  await approve.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => posts).toContain("approve");
  await expect(page.getByRole("status")).toContainText("Approved. Stock updated.");

  const decline = page.getByRole("button", { name: "Decline Hydraulic hose 3/8 in for Imran Khan" });
  await decline.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Decline this request?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(decline).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Not needed");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect.poll(() => posts).toContain("decline");
});

test("should keep tab state in the URL and move between tabs with the arrow keys", async ({ page }) => {
  await serve(page);
  await page.goto("/requests");
  await page.getByRole("tab", { name: /Pending/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/status=approved/);
  await expect(page.getByRole("tab", { name: /Approved/ })).toBeFocused();
});
