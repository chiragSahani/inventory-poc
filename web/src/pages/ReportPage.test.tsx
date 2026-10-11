import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { consumption, serveReports, valuation } from "../test/reports";
import { renderApp } from "../test/utils";

async function open(path: string, role: "admin" | "manager" | "store" = "admin"): Promise<void> {
  signIn(role);
  renderApp(path);
  await screen.findByRole("heading", { level: 1 });
}

describe("reports hub", () => {
  it("should group the reports and link each one", async () => {
    serveReports(valuation);
    await open("/reports");
    expect(await screen.findByRole("heading", { level: 2, name: "What is on the shelf" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "What is used" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Stock valuation/ })).toHaveAttribute("href", "/reports/valuation");
    expect(screen.getByRole("link", { name: /Consumption/ })).toHaveAttribute("href", "/reports/consumption");
  });

  it("should keep reports from a storekeeper", async () => {
    serveReports(valuation);
    signIn("store");
    renderApp("/reports");
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Reports" })).not.toBeInTheDocument());
  });
});

describe("a report", () => {
  it("should show the key figures, the chart, the rows and a total", async () => {
    serveReports(valuation);
    await open("/reports/valuation");
    const figures = await screen.findByRole("region", { name: "Key figures" });
    expect(await within(figures).findByText("₹1,150")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Value by category\. Filters is the largest at ₹950/ })).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Stock valuation" });
    const pad = within(table).getByRole("rowheader", { name: "Brake pad set" }).closest("tr") as HTMLElement;
    expect(within(pad).getByText("₹100")).toBeInTheDocument();
    expect(within(table).getByText("Total")).toBeInTheDocument();
    expect(within(table).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("should ask for the period chosen, and wait for both dates of a custom one", async () => {
    const seen = serveReports((q) => consumption({ period: { from: q.get("from") ?? "", to: q.get("to") ?? "", label: "x" } }));
    await open("/reports/consumption");
    const user = userEvent.setup();
    await waitFor(() => expect(seen.queries).toEqual([""]));
    await user.selectOptions(screen.getByRole("combobox", { name: "Period" }), "last-month");
    await waitFor(() => expect(seen.queries.at(-1)).toBe("?period=last-month"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Period" }), "custom");
    expect(await screen.findByText(/Pick the first and last date/)).toBeInTheDocument();
    const count = seen.queries.length;
    await user.type(screen.getByLabelText("From"), "2026-04-01");
    await user.type(screen.getByLabelText("To"), "2026-04-30");
    await waitFor(() => expect(seen.queries.at(-1)).toBe("?period=custom&from=2026-04-01&to=2026-04-30"));
    expect(seen.queries.length).toBe(count + 1);
  });

  it("should pass the grouping chosen for consumption", async () => {
    const seen = serveReports(consumption());
    await open("/reports/consumption");
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Group by" }), "category");
    await waitFor(() => expect(seen.queries.at(-1)).toBe("?by=category"));
  });

  it("should download the file in the format chosen", async () => {
    const seen = serveReports(valuation);
    await open("/reports/valuation");
    await screen.findByRole("table", { name: "Stock valuation" });
    await userEvent.click(screen.getByRole("button", { name: "Excel" }));
    await userEvent.click(screen.getByRole("button", { name: "PDF" }));
    await waitFor(() => expect(seen.files).toEqual(["valuation:xlsx", "valuation:pdf"]));
  });

  it("should say so when nothing matches, and when only some rows are shown", async () => {
    serveReports(consumption({ rows: [], total: 0 }));
    await open("/reports/consumption");
    expect(await screen.findByText("Nothing to show")).toBeInTheDocument();
    serveReports(consumption({ total: 900 }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Period" }), "quarter");
    expect(await screen.findByText("Showing the first 1 of 900 rows. The downloaded file has all of them.")).toBeInTheDocument();
  });

  it("should show the server's reason, and let the person try again", async () => {
    serveReports(valuation);
    server.use(http.get("/api/reports/:id", () => HttpResponse.json({ success: false, data: null, error: { code: "X", message: "The report couldn't be made." }, meta: null }, { status: 500 })));
    await open("/reports/valuation");
    expect(await screen.findByText("The report couldn't be made.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try again|Retry/ })).toBeInTheDocument();
  });
});

describe("money in a report", () => {
  it("should show no money columns, figures or chart when a manager opens the valuation report", async () => {
    serveReports(valuation);
    await open("/reports/valuation", "manager");
    const table = await screen.findByRole("table", { name: "Stock valuation" });
    expect(within(table).getByRole("columnheader", { name: "On hand" })).toBeInTheDocument();
    for (const name of ["Average cost", "Value"]) expect(within(table).queryByRole("columnheader", { name })).not.toBeInTheDocument();
    expect(screen.queryByText("Stock value")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).not.toHaveTextContent("₹");
  });
});
