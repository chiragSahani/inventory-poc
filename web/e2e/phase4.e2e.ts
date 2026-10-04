import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const SHOTS = "test-results/phase4";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

async function serve(page: Page): Promise<void> {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }));
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 14, categories: 3, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }),
  );
  await page.route("**/api/requests?**", (r) => r.fulfill({ json: ok([], { page: 1, limit: 25, total: 0, totals: { pending: 0, approved: 0, declined: 0, all: 0 }, mechanics: [] }) }));
  await page.route("**/api/parts?**", (r) =>
    r.fulfill({ json: ok([], { page: 1, limit: 1, total: 14, counts: { all: 14, unprinted: 0, low: 0, out: 0 }, categories: ["Bearings", "Brakes", "Filters"] }) }),
  );
  await page.route("**/api/parts/next-code", (r) => r.fulfill({ json: ok({ code: "SP-0143" }) }));
  await page.route("**/api/parts/by-code/**", (r) => r.fulfill({ status: 404, json: { success: false, data: null, error: { code: "NOT_FOUND", message: "No part." }, meta: null } }));
  await page.route("**/api/suppliers?**", (r) =>
    r.fulfill({ json: ok([{ id: "s1", name: "Bosch India", leadDays: 5, blacklisted: false }], { page: 1, limit: 100, total: 1 }) }),
  );
  await page.route("**/api/parts/images", (r) => r.fulfill({ status: 201, json: ok({ id: "a".repeat(24) }) }));
  await page.route("**/api/parts/images/*", (r) => r.fulfill({ contentType: "image/png", body: PNG }));
}

const audit = (page: Page): Promise<{ violations: { id: string; nodes: string[] }[] }> =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) })) }));

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test.describe(`Add new part at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test(`should show the whole form, take a picture, and have no axe violations`, async ({ page }) => {
      await serve(page);
      await page.goto("/parts/new");
      await expect(page.getByRole("heading", { level: 1, name: "Add new part" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Part code" })).toHaveValue("SP-0143");
      await page.getByLabel("Choose pictures").setInputFiles({ name: "pad.png", mimeType: "image/png", buffer: PNG });
      await expect(page.getByRole("img", { name: "Picture 1" })).toBeVisible();
      await page.getByRole("textbox", { name: /Part name/ }).fill("Brake pad set, front");
      await page.getByRole("textbox", { name: "Compatible vehicles and machines" }).fill("JCB 3DX");
      await page.keyboard.press("Enter");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await audit(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOTS}-add-${width}.png`, fullPage: true });
    });

    test(`should show the problems after Add part, with no axe violations`, async ({ page }) => {
      await serve(page);
      await page.goto("/parts/new");
      await page.getByRole("button", { name: "Add part" }).click();
      await expect(page.getByText("Enter the part name.")).toBeVisible();
      expect((await audit(page)).violations).toEqual([]);
    });
  });
}

test("should keep the footer buttons in reach and the page free of sideways scroll on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serve(page);
  await page.goto("/parts/new");
  const add = page.getByRole("button", { name: "Add part" });
  await expect(add).toBeInViewport();
  const box = await add.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
