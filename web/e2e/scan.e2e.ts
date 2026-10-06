import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const part = { sku: "SP-0001", name: "Brake pad set, front", rack: "R2-B4", category: "Brakes", onHand: 10, reorderAt: 4, pendingRequests: [] };

async function serve(page: Page): Promise<{ cancelled: string[] }> {
  const seen = { cancelled: [] as string[] };
  let today: object[] = [];
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } } } }),
  );
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Sam Store", role: "store" } }) }),
  );
  await page.route("**/api/parts/by-code/**", (r) => r.fulfill({ json: ok(part) }));
  await page.route("**/api/users?**", (r) => r.fulfill({ json: ok([{ id: "m1", name: "Rahul Verma" }], { page: 1, limit: 1, total: 1 }) }));
  await page.route("**/api/movements?**", (r) => r.fulfill({ json: ok(today, { page: 1, limit: 50, total: today.length }) }));
  await page.route("**/api/issue-requests", (r) => {
    today = [{ id: "R-0001", kind: "issued", pending: false, sku: part.sku, partName: part.name, who: "Rahul Verma", qty: 1, at: new Date().toISOString() }];
    return r.fulfill({ status: 201, json: ok({ id: "R-0001", status: "approved", partName: part.name, message: "ok" }) });
  });
  await page.route("**/api/issue-requests/R-0001/undo", (r) => {
    seen.cancelled.push("R-0001");
    today = [];
    return r.fulfill({ json: ok({ id: "R-0001", status: "cancelled", message: "ok" }) });
  });
  await page.goto("/scan");
  await expect(page.getByRole("heading", { level: 1, name: "Scan" })).toBeVisible();
  return seen;
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

test("should issue and undo with a simulated scanner and the keyboard only", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seen = await serve(page);
  await expect(page.getByLabel("Part code")).toBeFocused();

  // Focus is away from the field: the burst is still caught.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.type("SP-0001", { delay: 5 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Brake pad set, front" })).toBeVisible();

  await page.getByLabel("Issue to").focus();
  await page.keyboard.type("Rahul");
  await expect(page.getByLabel("Issue to")).toHaveValue("m1");
  await expect(page.getByRole("button", { name: "Issue 1 to Rahul Verma" })).toBeEnabled();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("status")).toContainText("1 × Brake pad set, front issued to Rahul Verma");
  await expect(page.getByLabel("Part code")).toBeFocused();

  for (let i = 0; i < 30 && (await page.locator(":focus").getAttribute("aria-label")) !== "Undo 1 × Brake pad set, front"; i += 1) {
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Enter");
  await expect.poll(() => seen.cancelled).toEqual(["R-0001"]);
  await expect(page.getByText("Nothing scanned yet today.")).toBeVisible();
});

test("should have no axe violations on /scan at 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serve(page);
  expect((await audit(page)).violations).toEqual([]);
  await page.screenshot({ path: "test-results/scan-1440-empty.png" });
  await page.getByLabel("Part code").fill("SP-0001");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Brake pad set, front" })).toBeVisible();
  expect((await audit(page)).violations).toEqual([]);
  await page.screenshot({ path: "test-results/scan-1440-part.png" });
});

test.describe("phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    permissions: ["camera"],
  });

  test("should start the camera by itself and have no axe violations", async ({ page }) => {
    await serve(page);
    await expect(page.getByText("Point at a part label")).toBeVisible();
    await expect(page.locator("video")).toBeVisible();
    await expect.poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should type a code from a sheet, then keep every action in the bottom half above the tab bar", async ({ page }) => {
    await serve(page);
    await page.getByRole("button", { name: "Type a code instead" }).click();
    await page.getByLabel("Part code").fill("SP-0001");
    await page.getByRole("button", { name: "Look up" }).click();
    const sheet = page.getByRole("region", { name: "Scan result" });
    await expect(sheet.getByRole("heading", { name: "Brake pad set, front" })).toBeVisible();
    await sheet.getByLabel("Issue to").selectOption("m1");
    const confirm = sheet.getByRole("button", { name: "Issue 1 to Rahul Verma" });
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    const [c, t] = await Promise.all([confirm.boundingBox(), tabs.boundingBox()]);
    expect(c && c.y > 844 / 2).toBe(true);
    expect(c && t && c.y + c.height <= t.y).toBe(true);
    expect(c && c.height >= 52).toBe(true);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations with the type-a-code sheet open", async ({ page }) => {
    await serve(page);
    await page.getByRole("button", { name: "Type a code instead" }).click();
    await expect(page.getByRole("dialog", { name: "Type a code" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
});

test("should have no axe violations for the unknown-code and out-of-stock states", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serve(page);
  await page.route("**/api/parts/by-code/**", (r) =>
    r.request().url().endsWith("EMPTY-1")
      ? r.fulfill({ json: ok({ ...part, sku: "EMPTY-1", onHand: 0 }) })
      : r.fulfill({ status: 404, json: { success: false, data: null, error: { code: "NOT_FOUND", message: "No part has the code ACC-XX-0001." }, meta: null } }),
  );
  await page.getByLabel("Part code").fill("ACC-XX-0001");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("No part has the code ACC-XX-0001.");
  expect((await audit(page)).violations).toEqual([]);

  await page.getByLabel("Part code").fill("EMPTY-1");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Out of stock. 0 on hand.");
  expect((await audit(page)).violations).toEqual([]);
});
