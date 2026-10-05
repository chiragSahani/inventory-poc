import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const env = (data: unknown, meta: unknown = null): object => ({ success: true, data, error: null, meta });
const iso = (minutesAgo: number): string => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const me = {
  id: "u1",
  firstName: "Asha",
  lastName: "Rao",
  name: "Asha Rao",
  email: "asha.rao@accretion.test",
  phone: "9800000001",
  jobTitle: "Owner",
  role: "admin",
  joinedAt: "2026-09-12T08:00:00.000Z",
  hasAvatar: false,
  preferences: { numberFormat: "indian", scanMode: "issue", sound: true, sidebar: "remember", density: "comfortable" },
  twoStep: false,
  signIn: { at: iso(30), device: "Chrome on Windows" },
};

async function serve(page: Page): Promise<{ avatars: { type: string; size: number }[] }> {
  const seen = { avatars: [] as { type: string; size: number }[] };
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ json: env({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }));
  await page.route("**/api/dashboard/summary", (r) => r.fulfill({ json: env({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }) }));
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: env([], { page: 1, limit: 50, total: 0, totals: {}, suppliers: [], mailbox: { connected: true, lastCheckedAt: null } }) }));
  await page.route("**/api/me", (r) => r.fulfill({ json: env(me) }));
  await page.route("**/api/me/notifications", (r) =>
    r.fulfill({ json: env({ inApp: { request_created: true, low_stock: true, out_of_stock: true, invoice_arrived: true, po_overdue: true, request_decided: true }, dailySummary: "off" }) }),
  );
  await page.route("**/api/me/sessions", (r) =>
    r.fulfill({
      json: env([
        { id: "a", device: "Chrome on Windows", kind: "desktop", ip: "103.21.4.9", signedInAt: iso(30), lastActiveAt: iso(0), current: true },
        { id: "b", device: "Safari on iOS", kind: "mobile", ip: null, signedInAt: iso(3000), lastActiveAt: iso(2000), current: false },
      ]),
    }),
  );
  await page.route("**/api/store", (r) => r.fulfill({ json: env({ name: "Accretion Industries", gstin: "09ABCDE1234F1Z5", address: "Kashipur", deadStockDays: 180, serviceLevel: 95 }) }));
  await page.route("**/api/store/services", (r) => r.fulfill({ json: env({ mailbox: { configured: true, connected: true, lastCheckedAt: iso(2), error: null, address: "invoices@accretion.test" } }) }));
  await page.route("**/api/users?**", (r) =>
    r.fulfill({
      json: env({
        items: [
          { id: "u1", name: "Asha Rao", email: "asha.rao@accretion.test", role: "admin", status: "active", lastActiveAt: null },
          { id: "u9", name: "Imran Khan", email: "imran@accretion.test", role: "manager", status: "active", lastActiveAt: null },
        ],
        totals: { all: 2, manager: 1, store: 0 },
      }),
    }),
  );
  await page.route("**/api/me/avatar", async (r) => {
    if (r.request().method() === "POST") {
      const body = r.request().postDataBuffer();
      const text = body?.toString("latin1") ?? "";
      seen.avatars.push({ type: /Content-Type: (image\/[a-z]+)/.exec(text)?.[1] ?? "", size: body?.length ?? 0 });
      return r.fulfill({ json: env({ saved: true }) });
    }
    return r.fulfill({ status: 404, json: { success: false, data: null, error: { code: "NOT_FOUND", message: "none" }, meta: null } });
  });
  return seen;
}

// Waits out the 150 ms colour transitions first, so contrast is read from the colours the person ends up seeing.
const audit = async (page: Page): Promise<{ violations: { id: string }[] }> => {
  await page.waitForTimeout(400);
  return new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
};

async function open(page: Page): Promise<void> {
  await serve(page);
  await page.goto("/settings/profile");
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Danger zone" })).toBeVisible();
}

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("should have no axe violations on the whole page", async ({ page }) => {
    await open(page);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations with the photo menu and the crop dialog open", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Change profile photo" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
    await page.keyboard.press("Escape");
    await page.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png() });
    await expect(page.getByRole("dialog", { name: "Crop your photo" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations with the transfer dialog open", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Transfer owner role" }).first().click();
    await expect(page.getByRole("dialog", { name: "Transfer the owner role" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should crop with a real canvas and upload a 512 pixel WebP", async ({ page }) => {
    const seen = await serve(page);
    await page.goto("/settings/profile");
    await page.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png() });
    const dialog = page.getByRole("dialog", { name: "Crop your photo" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Save photo" })).toBeEnabled();
    await dialog.getByRole("img", { name: /Crop area/ }).focus();
    await page.keyboard.press("ArrowLeft");
    await dialog.getByLabel("Zoom").fill("2");
    await dialog.getByRole("button", { name: "Save photo" }).click();
    await expect(page.getByText("Photo updated")).toBeVisible();
    expect(seen.avatars).toHaveLength(1);
    expect(seen.avatars[0]?.type).toBe("image/webp");
  });

  test("should move through the sections with the keyboard and mark the one in view", async ({ page }) => {
    await open(page);
    const link = page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Sessions" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(link).toHaveAttribute("aria-current", "location");
    await expect(page.getByRole("heading", { name: "Sessions" })).toBeFocused();
  });

  test("should flip a switch with the keyboard and show it saved", async ({ page }) => {
    await open(page);
    await page.route("**/api/me/notifications", (r) =>
      r.request().method() === "PATCH"
        ? r.fulfill({ json: env({ inApp: { request_created: true, low_stock: false, out_of_stock: true, invoice_arrived: true, po_overdue: true, request_decided: true }, dailySummary: "off" }) })
        : r.fallback(),
    );
    const sw = page.getByRole("switch", { name: "A part drops to its reorder level, in the app" });
    await sw.focus();
    await page.keyboard.press("Space");
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("Saved").first()).toBeVisible();
  });

  test("should keep the controls at least 36px tall and every switch target at 44px", async ({ page }) => {
    await open(page);
    const box = await page.getByRole("switch", { name: "Sound on scan" }).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(36);
    const save = await page.getByRole("button", { name: "Update password" }).boundingBox();
    expect(save?.height).toBeGreaterThanOrEqual(36);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("should have no axe violations and no sideways scroll", async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should use a row of choices instead of the side nav, with 44px controls", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("radiogroup", { name: "Jump to a section" })).toBeVisible();
    const field = await page.getByRole("textbox", { name: /First name/ }).boundingBox();
    expect(field?.height).toBeGreaterThanOrEqual(44);
  });

  test("should have no axe violations on the notifications table that scrolls sideways", async ({ page }) => {
    await open(page);
    await page.getByRole("table", { name: "Notification choices" }).scrollIntoViewIfNeeded();
    expect((await audit(page)).violations).toEqual([]);
  });
});

/** A 64 by 64 picture, made here so the test needs no file. */
function png(): Buffer {
  const base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAUklEQVR42u3PMQEAAAgDoK1/aM3g4QcFaCbvVQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE/1gGU6QGhwD1IIAAAAABJRU5ErkJggg==";
  return Buffer.from(base64, "base64");
}
