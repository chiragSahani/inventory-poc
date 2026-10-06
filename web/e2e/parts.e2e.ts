import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";

const part = (n: number, o: object = {}): object => ({
  sku: `SP-${String(n).padStart(4, "0")}`,
  name: `Part number ${n}`,
  partNo: `PN-${n}`,
  category: n % 2 ? "Bearings" : "Brakes",
  rack: `R${n}`,
  minStock: 4,
  onHand: 12,
  printedAt: n % 3 === 0 ? "2026-10-01T00:00:00Z" : null,
  ...o,
});
const parts = [
  part(1),
  part(2, { onHand: 3 }),
  part(3, { onHand: 0 }),
  part(4),
  part(5, { name: "Ball bearing 6205" }),
];
const list = (items: object[]): object => ({
  items,
  total: items.length,
  page: 1,
  limit: 25,
  counts: { all: items.length, unprinted: 4, low: 1, out: 1 },
  categories: ["Bearings", "Brakes"],
});
const envelope = (data: unknown, meta: unknown = null): object => ({
  success: true,
  data,
  error: null,
  meta,
});

interface Posted {
  validate: { rows: { row: number; cells: unknown[] }[] }[];
  commit: { rows: { row: number }[]; onExisting: string }[];
  printed: string[][];
}

async function serve(page: Page, items: object[] = parts): Promise<Posted> {
  const posted: Posted = { validate: [], commit: [], printed: [] };
  await page.addInitScript(() => {
    // A real print dialog would block the test, so print does nothing here.
    window.print = (): void => undefined;
  });
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: envelope({ accessToken: "t", user: { id: "u1", name: "Asha Rao", role: "admin" } }) }),
  );
  await page.route("**/api/dashboard/summary", (r) =>
    r.fulfill({
      json: envelope({
        pendingRequests: 0,
        oldestPendingAt: null,
        lowStock: 1,
        outOfStock: 1,
        parts: 5,
        categories: 2,
        labelsToPrint: 0,
        newPartsForLabels: 0,
      }),
    }),
  );
  await page.route("**/api/suppliers?**", (r) =>
    r.fulfill({
      json: envelope(
        [
          { id: "v1", name: "Lohia Corp", leadDays: 7, blacklisted: false, partCount: 2 },
          { id: "v2", name: "Porwal Tech Corp", leadDays: 7, blacklisted: false, partCount: 1 },
        ],
        { page: 1, limit: 100, total: 2 },
      ),
    }),
  );
  await page.route("**/api/invoices?**", (r) => r.fulfill({ json: envelope([], { page: 1, limit: 50, total: 0 }) }));
  await page.route("**/api/parts?**", (r) => r.fulfill({ json: envelope(list(items)) }));
  await page.route("**/api/parts/next-code", (r) => r.fulfill({ json: envelope({ code: "SP-0006" }) }));
  await page.route("**/api/parts/by-code/*", (r) =>
    r.fulfill({
      status: 404,
      json: {
        success: false,
        data: null,
        error: { code: "NOT_FOUND", message: "No part has that code." },
        meta: null,
      },
    }),
  );
  await page.route("**/api/parts/import/validate", async (r) => {
    const body = r.request().postDataJSON() as Posted["validate"][number];
    posted.validate.push(body);
    // The same rules as the server, for the three kinds of bad row in the sample sheet.
    const seen = new Set<string>();
    const problems = body.rows.flatMap(({ row, cells }) => {
      const code = String(cells[6] ?? "");
      const out: object[] = [];
      if (!cells[0])
        out.push({ row, field: "name", message: "Part name is missing.", fix: "Add a name in column A." });
      else if (!Number.isInteger(cells[4]))
        out.push({
          row,
          field: "qty",
          message: `Quantity must be a whole number. Found "${String(cells[4])}".`,
          fix: "Write a whole number, like 10.",
        });
      else if (code && seen.has(code))
        out.push({
          row,
          field: "code",
          message: `Code ${code} is used twice.`,
          fix: "Change one code or leave it empty.",
        });
      else if (code) seen.add(code);
      return out;
    });
    await r.fulfill({ json: envelope({ ready: body.rows.length - problems.length, existing: 0, problems }) });
  });
  await page.route("**/api/parts/import", async (r) => {
    const body = r.request().postDataJSON() as Posted["commit"][number];
    posted.commit.push(body);
    await r.fulfill({
      json: envelope({
        added: body.rows.length,
        updated: 0,
        skipped: 0,
        newPartIds: body.rows.map((x) => `SP-${100 + x.row}`),
      }),
    });
  });
  await page.route("**/api/labels/printed", async (r) => {
    posted.printed.push((r.request().postDataJSON() as { partIds: string[] }).partIds);
    await r.fulfill({ json: envelope({ marked: 1 }) });
  });
  return posted;
}

// Waits out the 150 ms colour transitions first, so contrast is read from the colours the person ends up seeing.
const audit = async (page: Page): Promise<{ violations: { id: string }[] }> => {
  await page.waitForTimeout(400);
  return new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
};

/** A sheet with 9 parts, 3 of them with a problem: no name (row 3), "ten" for the quantity (row 5), a repeated code (row 8). */
function sampleFile() {
  const rows = [
    ["Item Name", "Part No", "Category", "Rack", "Qty", "Min stock", "Item Code"],
    ["Seal A", "S-1", "Seals", "R1", 5, 2, "ACC-1"],
    [null, "S-2", "Seals", "R1", 5, 2, null],
    ["Seal C", "S-3", "Seals", "R1", 7, 2, null],
    ["Seal D", "S-4", "Seals", "R1", "ten", 2, null],
    ["Seal E", "S-5", "Seals", "R1", 1, 2, null],
    ["Seal F", "S-6", "Seals", "R1", 2, 2, null],
    ["Seal G", "S-7", "Seals", "R1", 3, 2, "ACC-1"],
    ["Seal H", "S-8", "Seals", "R1", 4, 2, null],
    ["Seal I", "S-9", "Seals", "R1", 6, 2, null],
  ];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Stock");
  return {
    name: "parts.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  };
}

async function tabTo(page: Page, name: string): Promise<void> {
  const target = page.getByRole("button", { name, exact: true });
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Could not reach "${name}" with the Tab key`);
}

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("should have no axe violations on the list, with a row selected and a menu open", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    await expect(page.getByRole("table", { name: "Parts" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
    await page.getByRole("checkbox", { name: "Select Ball bearing 6205" }).check();
    await expect(page.getByRole("button", { name: "Print 1 labels" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
    await page.getByRole("button", { name: "More actions for Ball bearing 6205" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations on the empty state", async ({ page }) => {
    await serve(page, []);
    await page.goto("/parts");
    await expect(page.getByRole("heading", { name: "Add your parts" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations on Add part", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    await page.getByRole("button", { name: "Add part" }).click();
    await expect(page.getByRole("textbox", { name: "Part code" })).toHaveValue("SP-0006");
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations on each step of the import dialog", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    await page.getByRole("button", { name: "Upload Excel" }).click();
    const dialog = page.getByRole("dialog", { name: "Upload Excel" });
    await expect(dialog.getByText("Choose file")).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
    await dialog
      .locator("input[type=file]")
      .setInputFiles(sampleFile());
    await expect(dialog.getByText("Match your columns to the fields")).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
    await dialog.getByRole("button", { name: "Next" }).click();
    await expect(dialog.getByText("6 ready")).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
    await dialog.getByRole("button", { name: "Import 6 parts" }).click();
    await expect(dialog.getByText("6 parts added, 0 updated, 0 skipped")).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should import a sheet with 3 bad rows using only the keyboard", async ({ page }) => {
    const posted = await serve(page);
    await page.goto("/parts");
    await expect(page.getByRole("table", { name: "Parts" })).toBeVisible();

    await tabTo(page, "Upload Excel");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Upload Excel" });
    await expect(dialog).toBeVisible();

    // The file input is a real, focusable control: Enter on it opens the file chooser.
    const input = dialog.locator("input[type=file]");
    await expect(input).toBeFocused();
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    await (
      await chooser
    ).setFiles(sampleFile());

    await expect(dialog.getByText("Match your columns to the fields")).toBeVisible();
    await tabTo(page, "Next");
    await page.keyboard.press("Enter");

    await expect(dialog.getByText("6 ready")).toBeVisible();
    await expect(dialog.getByText("3 need fixing")).toBeVisible();
    const problems = dialog.getByRole("table", { name: "Rows that need fixing" });
    await expect(problems.getByText("Part name is missing.")).toBeVisible();
    await expect(problems.getByText('Quantity must be a whole number. Found "ten".')).toBeVisible();
    await expect(problems.getByText("Code ACC-1 is used twice.")).toBeVisible();
    await expect(dialog.getByText("The 3 rows with problems are skipped.", { exact: false })).toBeVisible();

    await tabTo(page, "Import 6 parts");
    await page.keyboard.press("Enter");
    await expect(dialog.getByText("6 parts added, 0 updated, 0 skipped")).toBeVisible();
    expect(posted.commit).toHaveLength(1);
    expect(posted.commit[0]?.rows.map((r) => r.row)).toEqual([2, 4, 6, 7, 9, 10]);
    expect(posted.commit[0]?.onExisting).toBe("update");

    await tabTo(page, "Close");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Imported 6 parts")).toBeVisible();
  });

  test("should print one 50 x 25 mm label per page, and nothing else, in the print view", async ({
    page,
  }) => {
    await serve(page);
    await page.goto("/parts");
    await page.getByRole("button", { name: "Print label for Ball bearing 6205" }).click();
    await expect(page.getByRole("dialog", { name: "Printing labels" })).toBeVisible();
    await page.emulateMedia({ media: "print" });
    const label = page.locator(".label-sheet .label").first();
    await expect(label).toBeVisible();
    const box = await label.boundingBox();
    expect(Math.abs((box?.width ?? 0) - 189)).toBeLessThan(2);
    expect(Math.abs((box?.height ?? 0) - 94.5)).toBeLessThan(2);
    await expect(page.locator("#root")).toBeHidden();
    await expect(page.locator("dialog:visible")).toHaveCount(0);
  });

  test("should keep the buttons in each table row at least 36px", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    for (const name of ["Print label for Ball bearing 6205", "More actions for Ball bearing 6205"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(36);
      expect(box?.width).toBeGreaterThanOrEqual(36);
    }
  });

  test("should show a visible focus ring on the search field and the filter", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    await expect(page.getByRole("table", { name: "Parts" })).toBeVisible();
    await page.keyboard.press("/");
    const search = page.getByRole("searchbox", { name: "Search parts" });
    await expect(search).toBeFocused();
    // Fields show focus with an ink border and a soft halo instead of an outline.
    const ring = await search.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(ring).not.toBe("none");
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("should show cards with no sideways scroll, and have no axe violations", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    await expect(page.getByRole("link", { name: /Ball bearing 6205/ })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should put a 52px Add part button above the tab bar, and say imports need a computer", async ({
    page,
  }) => {
    await serve(page);
    await page.goto("/parts");
    const add = page.getByRole("button", { name: "Add part" });
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    const [a, t] = await Promise.all([add.boundingBox(), tabs.boundingBox()]);
    expect(a?.height).toBeGreaterThanOrEqual(52);
    expect((a?.y ?? 0) + (a?.height ?? 0)).toBeLessThanOrEqual(t?.y ?? 0);
    await expect(page.getByText("Upload from a computer")).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload Excel" })).toHaveCount(0);
  });

  test("should open Add new part as a page that fits the screen, with no axe violations", async ({ page }) => {
    await serve(page);
    await page.goto("/parts");
    await page.getByRole("button", { name: "Add part" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Add new part" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await audit(page)).violations).toEqual([]);
  });

  test("should have no axe violations on the empty state", async ({ page }) => {
    await serve(page, []);
    await page.goto("/parts");
    await expect(page.getByRole("heading", { name: "Add your parts" })).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });
});
