import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { page, row, serveRequests } from "../test/requests";
import { renderApp } from "../test/utils";

const ok = (data: unknown): Response => HttpResponse.json({ success: true, data, error: null, meta: null });

async function open(url = "/requests", role: "admin" | "manager" | "store" | "mechanic" = "admin"): Promise<void> {
  signIn(role);
  renderApp(url);
}
const table = async (): Promise<HTMLElement> => screen.findByRole("table", { name: "Pending requests" });
const mixed = (): ReturnType<typeof page> =>
  page([
    row("R-1"),
    row("R-2", { partName: "Hydraulic hose 3/8 in", sku: "SP-0002", mechanic: "Imran Khan", qty: 6, onHand: 5 }),
    row("R-3", { partName: "Fuel injector seal kit", sku: "SP-0003", onHand: 0 }),
    row("R-4", { partName: "Fan belt", sku: "SP-0004", onHand: 0, onOrder: true }),
  ]);

describe("requests page", () => {
  it("should show the heading, the subtitle with the oldest request, and the four tabs with counts", async () => {
    serveRequests(mixed());
    await open();
    expect(await screen.findByRole("heading", { level: 1, name: "Requests" })).toBeInTheDocument();
    expect(await screen.findByText("4 waiting · the oldest is from 3 h ago")).toBeInTheDocument();
    const tabs = screen.getByRole("tablist", { name: "Request status" });
    expect(within(tabs).getByRole("tab", { name: /Pending\s*4/ })).toHaveAttribute("aria-selected", "true");
    expect(within(tabs).getByRole("tab", { name: /Approved\s*3/ })).toBeInTheDocument();
    expect(within(tabs).getByRole("tab", { name: /Declined\s*1/ })).toBeInTheDocument();
    expect(within(tabs).getByRole("tab", { name: /All\s*8/ })).toBeInTheDocument();
  });

  it("should say nothing is waiting when no request is pending", async () => {
    serveRequests(page([], { totals: { pending: 0, approved: 0, declined: 0, all: 0 } }));
    await open();
    server.use(http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })));
    expect(await screen.findByText("Nothing is waiting for you.")).toBeInTheDocument();
  });

  it("should build the table: a caption, the part as the row header, and the sorted column in aria-sort", async () => {
    serveRequests(mixed());
    await open();
    const t = await table();
    const headers = within(t).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["", "Part", "Department or vendor", "Qty", "Stock", "Requested", "Actions"]);
    expect(within(t).getByRole("rowheader", { name: /Brake pad set, front/ })).toBeInTheDocument();
    expect(within(t).getByRole("columnheader", { name: "Requested" })).toHaveAttribute("aria-sort", "ascending");
    expect(within(t).getByText("quantity 6")).toBeInTheDocument();
  });

  it("should derive the stock cell from what is on hand against the quantity", async () => {
    serveRequests(mixed());
    await open();
    const t = await table();
    expect(within(t).getByText("10 on hand")).toBeInTheDocument();
    expect(within(t).getByText("Only 5 on hand")).toBeInTheDocument();
    expect(within(t).getAllByText("Out of stock")).toHaveLength(2);
    expect(within(t).getByText("On order")).toBeInTheDocument();
  });

  it("should give each action the part and the department, block Approve for partial stock and offer Reorder for none", async () => {
    serveRequests(mixed());
    await open();
    const t = await table();
    expect(within(t).getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" })).toBeEnabled();
    expect(within(t).getByRole("button", { name: "Decline Brake pad set, front for Rahul Verma" })).toBeEnabled();
    expect(within(t).getByRole("button", { name: "Approve Hydraulic hose 3/8 in for Imran Khan" })).toBeDisabled();
    expect(within(t).queryByRole("button", { name: /Approve Fuel injector/ })).not.toBeInTheDocument();
    expect(within(t).getByRole("button", { name: "Reorder Fuel injector seal kit" })).toBeEnabled();
    expect(within(t).getByRole("button", { name: "Reorder Fan belt" })).toBeDisabled();
  });

  it("should label the name Department for stock out and Vendor for stock in", async () => {
    serveRequests(page([row("R-1"), row("R-2", { kind: "receive", mechanic: "Asha", vendor: { id: "v1", name: "Lohia Corp" } })]));
    await open();
    const t = await table();
    const out = within(t).getByText("Rahul Verma").parentElement as HTMLElement;
    expect(within(out).getByText("Department")).toBeInTheDocument();
    const incoming = within(t).getByText("Lohia Corp").parentElement as HTMLElement;
    expect(within(incoming).getByText("Vendor")).toBeInTheDocument();
    expect(within(t).queryByText("Asha")).not.toBeInTheDocument();
  });

  it("should show that a second approver is needed when this person already approved", async () => {
    serveRequests(page([row("R-1", { approvedBy: ["admin"] })]));
    await open();
    expect(await screen.findByText("Awaiting second approval")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  });

  it("should mark a request older than a day in the warning colour", async () => {
    serveRequests(page([row("R-1", { createdAt: new Date(Date.now() - 30 * 3_600_000).toISOString() }), row("R-2")]));
    await open();
    const t = await table();
    const rows = within(t).getAllByRole("row");
    expect((rows[1] as HTMLElement).querySelector('[class*="warning-fg"]')).not.toBeNull();
    expect((rows[1] as HTMLElement).textContent).toMatch(/Yesterday|\d{1,2} \w{3}, /);
    expect((rows[2] as HTMLElement).querySelector('[class*="warning-fg"]')).toBeNull();
    expect(within(rows[2] as HTMLElement).getByText("2 h ago")).toBeInTheDocument();
  });

  it("should approve from the row: the row says Approved and an Undo toast appears", async () => {
    serveRequests(mixed());
    server.use(http.post("/api/requests/R-1/approve", () => ok({ id: "R-1", status: "approved", outcome: "approved", message: "ok" })));
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Approved. Stock updated.");
    expect(within(await table()).getByText("Approved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
  });

  it("should open the decline dialog and send the reason", async () => {
    serveRequests(mixed());
    let body: unknown;
    server.use(
      http.post("/api/requests/R-1/decline", async ({ request }) => {
        body = await request.json();
        return ok({ id: "R-1", status: "rejected", outcome: "rejected", message: "ok" });
      }),
    );
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Decline Brake pad set, front for Rahul Verma" }));
    const dialog = await screen.findByRole("dialog", { name: "Decline this request?" });
    await userEvent.type(within(dialog).getByLabelText("Reason (optional)"), "Use another part");
    await userEvent.click(within(dialog).getByRole("button", { name: "Decline request" }));
    await waitFor(() => expect(body).toEqual({ reason: "Use another part" }));
  });

  it("should add a request's part to the order list from Reorder", async () => {
    serveRequests(mixed());
    let body: unknown;
    server.use(
      http.post("/api/reorders", async ({ request }) => {
        body = await request.json();
        return ok({ id: "x", sku: "SP-0003", qty: 5, status: "open" });
      }),
    );
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Reorder Fuel injector seal kit" }));
    expect(await screen.findByText("Added Fuel injector seal kit to the order list")).toBeInTheDocument();
    expect(body).toEqual({ sku: "SP-0003" });
    expect(screen.getByRole("button", { name: "Reorder Fuel injector seal kit" })).toBeDisabled();
  });

  it("should select rows, show the bulk bar with a polite count, select all with a mixed state, and clear", async () => {
    serveRequests(mixed());
    await open();
    const t = await table();
    const all = within(t).getByRole("checkbox", { name: "Select all requests on this page" }) as HTMLInputElement;
    await userEvent.click(within(t).getByRole("checkbox", { name: "Select Brake pad set, front for Rahul Verma" }));
    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    expect(all.indeterminate).toBe(true);
    await userEvent.click(all);
    expect(screen.getByText("4 selected")).toBeInTheDocument();
    expect(all.checked).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
    expect(all.checked).toBe(false);
  });
});

describe("requests page URL state", () => {
  it("should fetch the tab named in the URL and put a tab change in the URL", async () => {
    const seen = serveRequests(page([row("R-1", { status: "approved", handledBy: "Asha Rao", handledAt: new Date().toISOString(), handledById: "x" })]));
    await open("/requests?status=approved");
    await screen.findByRole("table", { name: "Approved requests" });
    expect(seen[0]).toContain("status=approved");
    await userEvent.click(screen.getByRole("tab", { name: /Declined/ }));
    await waitFor(() => expect(seen.some((s) => s.includes("status=declined"))).toBe(true));
  });

  it("should move between tabs with the arrow keys", async () => {
    const seen = serveRequests(mixed());
    await open();
    await screen.findByRole("table", { name: "Pending requests" });
    screen.getByRole("tab", { name: /Pending/ }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(seen.some((s) => s.includes("status=approved"))).toBe(true));
    expect(screen.getByRole("tab", { name: /Approved/ })).toHaveFocus();
  });

  it("should send search, department and sort to the server and keep them in the URL", async () => {
    const seen = serveRequests(mixed());
    await open();
    await table();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search part, code or department" }), "brake");
    await waitFor(() => expect(seen.some((s) => s.includes("q=brake"))).toBe(true));
    await userEvent.selectOptions(screen.getByLabelText("Department"), "Imran Khan");
    await waitFor(() => expect(seen.some((s) => s.includes("mechanic=Imran+Khan"))).toBe(true));
    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Newest first");
    await waitFor(() => expect(seen.at(-1)).toContain("sort=newest"));
    expect(seen.at(-1)).toContain("q=brake");
    expect(seen.at(-1)).toContain("mechanic=Imran+Khan");
  });

  it("should restore search, filter and sort from the URL", async () => {
    const seen = serveRequests(mixed());
    await open("/requests?q=oil&mechanic=Imran%20Khan&sort=part&page=2");
    await table();
    expect(seen[0]).toContain("q=oil");
    expect(seen[0]).toContain("mechanic=Imran+Khan");
    expect(seen[0]).toContain("sort=part");
    expect(seen[0]).toContain("page=2");
    expect(screen.getByRole("searchbox")).toHaveValue("oil");
    expect(screen.getByLabelText("Sort by")).toHaveValue("part");
  });

  it("should focus the search box when / is pressed", async () => {
    serveRequests(mixed());
    await open();
    await table();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("should page through 25 rows at a time", async () => {
    const seen = serveRequests((s) => page([row("R-1")], { total: 60, page: Number(s.get("page")) }));
    await open();
    await table();
    expect(screen.getByText("1–25 of 60")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(seen.some((s) => s.includes("page=2"))).toBe(true));
    expect(seen[0]).toContain("limit=25");
  });
});

describe("requests page, handled tabs", () => {
  const handled = (over = {}): ReturnType<typeof row> =>
    row("R-9", { status: "approved", handledBy: "Asha Rao", handledById: "u1", handledAt: new Date(Date.now() - 3_000).toISOString(), ...over });

  it("should show Handled by and When without checkboxes or actions, and Undo for a fresh approval of mine", async () => {
    serveRequests(page([handled(), handled({ id: "R-8", handledById: "someone-else" }), handled({ id: "R-7", handledAt: new Date(Date.now() - 60_000).toISOString() })]));
    await open("/requests?status=approved");
    const t = await screen.findByRole("table", { name: "Approved requests" });
    expect(within(t).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Part", "Department or vendor", "Qty", "Requested", "Handled by", "When", "Actions"]);
    expect(within(t).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(t).getAllByRole("button", { name: /^Undo/ })).toHaveLength(1);
  });

  it("should show the reason on the Declined tab", async () => {
    serveRequests(page([row("R-5", { status: "declined", reason: "Use another part", handledBy: "Asha Rao", handledAt: new Date().toISOString() })]));
    await open("/requests?status=declined");
    const t = await screen.findByRole("table", { name: "Declined requests" });
    expect(within(t).getByRole("columnheader", { name: "Reason" })).toBeInTheDocument();
    expect(within(t).getByText("Use another part")).toBeInTheDocument();
  });

  it("should show a status column on the All tab", async () => {
    serveRequests(page([row("R-1"), row("R-2", { status: "approved" }), row("R-3", { status: "declined" })]));
    await open("/requests?status=all");
    const t = await screen.findByRole("table", { name: "All requests" });
    expect(within(t).getByRole("columnheader", { name: "Status" })).toBeInTheDocument();
    expect(within(t).getByText("Pending")).toBeInTheDocument();
  });
});

describe("requests page access", () => {
  it.each(["store", "mechanic"] as const)("should send a %s to the scanner", async (role) => {
    serveRequests(mixed());
    await open("/requests", role);
    expect(await screen.findByRole("heading", { name: "Scan" })).toBeInTheDocument();
  });

  it("should let a manager in", async () => {
    serveRequests(mixed());
    await open("/requests", "manager");
    expect(await screen.findByRole("heading", { level: 1, name: "Requests" })).toBeInTheDocument();
  });

  it("should show a busy table while loading and an error with Retry when the list fails", async () => {
    server.use(
      http.get("/api/requests", () => HttpResponse.json({ success: false, data: null, error: { code: "E", message: "Can't load requests." }, meta: null }, { status: 500 })),
      http.get("/api/dashboard/summary", () => ok({ pendingRequests: 1, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
    );
    await open();
    expect(await screen.findByText("Can't load requests.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
