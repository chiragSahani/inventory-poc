import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ok = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const user = (id: string, name: string, role: string, status: string): object => ({
  id, name, email: `${name.split(" ")[0]!.toLowerCase()}@accretion.in`, role, status, lastActiveAt: status === "active" ? new Date().toISOString() : null,
});
const users = [
  user("u1", "Asha Rao", "admin", "active"),
  user("u2", "Rahul Verma", "store", "active"),
  user("u3", "Priya Shah", "store", "invited"),
  user("u4", "Sunil Kumar", "manager", "disabled"),
  user("u5", "Meena Iyer", "manager", "active"),
];

async function serve(page: Page): Promise<void> {
  await page.route("**/api/invoices?**", (r) =>
    r.fulfill({ json: { success: true, data: [], error: null, meta: { page: 1, limit: 0, total: 0, totals: { "to-review": 0, tax: 0, proforma: 0, all: 0 }, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } } } }),
  );
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: ok({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({ json: ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 9, categories: 2, labelsToPrint: 0, newPartsForLabels: 0 }) }),
  );
  await page.route("**/api/users?**", (r) =>
    r.fulfill({ json: ok(users, { page: 1, limit: 5, total: 5, totals: { all: 5, manager: 2, store: 2 } }) }),
  );
  await page.goto("/users");
  await expect(page.getByRole("heading", { level: 1, name: "Users" })).toBeVisible();
  await expect(page.getByText("Rahul Verma")).toBeVisible();
}

const audit = (page: Page): Promise<{ violations: { id: string }[] }> =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

for (const width of [1440, 390]) {
  test(`should have no axe violations on /users at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    expect((await audit(page)).violations).toEqual([]);
  });

  test(`should have no axe violations with Add user open at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    await page.getByRole("button", { name: "Add user" }).click();
    await expect(page.getByRole("dialog", { name: "Add user" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
}
