import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { dashboardData, decision, failure, serveDashboard, summary } from "../test/dashboard";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

const approveR1 = (): Promise<void> =>
  userEvent.click(screen.getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" }));

async function openDashboard(): Promise<void> {
  signIn("admin");
  renderApp("/dashboard");
  await screen.findByRole("link", { name: /Stock value/ });
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
}

describe("dashboard", () => {
  it("should work the figures out again and reload them when the owner presses Refresh figures", async () => {
    const seen = serveDashboard();
    let runs = 0;
    server.use(http.post("/api/insights/run", () => {
      runs += 1;
      return HttpResponse.json({ success: true, data: { parts: 3 }, error: null, meta: null });
    }));
    await openDashboard();
    const before = seen.asked.length;
    await userEvent.click(screen.getByRole("button", { name: "Refresh figures" }));
    await waitFor(() => expect(seen.asked.length).toBeGreaterThan(before));
    expect(runs).toBe(1);
  });

  it("should say so when refreshing the figures fails", async () => {
    serveDashboard();
    server.use(http.post("/api/insights/run", () => failure("Couldn't refresh the figures. Try again.")));
    await openDashboard();
    await userEvent.click(screen.getByRole("button", { name: "Refresh figures" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't refresh the figures. Try again.");
  });

  it("should show the greeting, four cards with their changes in words, and the panels", async () => {
    serveDashboard();
    await openDashboard();
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Asha. 2 requests are waiting for you.")).toBeInTheDocument();
    const value = screen.getByRole("link", { name: /Stock value/ });
    expect(value).toHaveAttribute("href", "/parts");
    expect(value).toHaveTextContent("₹17.4L");
    expect(value).toHaveTextContent("up 12% on last month");
    const reorder = screen.getByRole("link", { name: /Parts to reorder/ });
    expect(reorder).toHaveAttribute("href", "/low-stock");
    expect(reorder).toHaveTextContent("7");
    expect(reorder).toHaveTextContent("2 out of stock · 5 low");
    const waiting = screen.getByRole("link", { name: /Requests waiting/ });
    expect(waiting).toHaveAttribute("href", "/requests");
    expect(waiting).toHaveTextContent("Oldest is 3 hours old");
    const use = screen.getByRole("link", { name: /Consumption this month/ });
    expect(use).toHaveTextContent("₹1.25L");
    expect(use).toHaveTextContent("up 24.8% on last month");
    for (const name of ["Consumption by category", "Stock health", "Runs out soonest", "Needs your approval", "Most used parts"]) {
      expect(screen.getByRole("heading", { level: 2, name: new RegExp(name) })).toBeInTheDocument();
    }
  });

  it("should show when the shelves were last counted and how accurate the system was", async () => {
    serveDashboard();
    server.use(http.get("/api/stock-counts/summary", () => HttpResponse.json({ success: true, data: { lastCountAt: "2026-09-28T10:00:00.000Z", accuracyPct: 96, open: 1 }, error: null, meta: null })));
    await openDashboard();
    const tile = await screen.findByRole("region", { name: "Stock count" });
    expect(tile).toHaveTextContent("96% accurate");
    expect(tile).toHaveTextContent("Last counted 28 Sept 2026 · 1 in progress");
    expect(within(tile).getByRole("link", { name: "Open stock counts" })).toHaveAttribute("href", "/stock-counts");
  });

  it("should say no count has been approved yet before the first one", async () => {
    serveDashboard();
    server.use(http.get("/api/stock-counts/summary", () => HttpResponse.json({ success: true, data: { lastCountAt: null, accuracyPct: null, open: 0 }, error: null, meta: null })));
    await openDashboard();
    expect(await screen.findByText("No count has been approved yet")).toBeInTheDocument();
  });

  it("should give the consumption chart a text summary and a table, and stock health its list in words", async () => {
    serveDashboard();
    await openDashboard();
    expect(screen.getByRole("group", { name: /Consumption by category\. Brakes led with ₹82,000 issued this month\./ })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "View as table" })[0]!);
    expect(screen.getByRole("rowheader", { name: "Brakes" })).toBeInTheDocument();
    const health = screen.getByRole("region", { name: "Stock health" });
    expect(within(health).getByText(/Out of stock/)).toBeInTheDocument();
    expect(within(health).getByText(/Not moving/)).toBeInTheDocument();
    expect(within(health).getByText(/6 parts · ₹12,40,000 · 71\.3%/)).toBeInTheDocument();
    expect(within(health).getByRole("link", { name: /See details/ })).toHaveAttribute("href", "/low-stock");
  });

  it("should ask for another period from the URL and when the select changes", async () => {
    const seen = serveDashboard();
    signIn("admin");
    renderApp("/dashboard?period=week");
    await screen.findByRole("link", { name: /Stock value/ });
    expect(seen.asked[0]).toContain("period=week");
    await userEvent.selectOptions(screen.getByLabelText("Period"), "quarter");
    await waitFor(() => expect(seen.asked.some((q) => q.includes("period=quarter"))).toBe(true));
  });

  it("should filter by category with a chip you can remove", async () => {
    const seen = serveDashboard();
    await openDashboard();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    await userEvent.selectOptions(screen.getByLabelText("Category"), "Brakes");
    await waitFor(() => expect(seen.asked.some((q) => q.includes("category=Brakes"))).toBe(true));
    const chip = await screen.findByRole("button", { name: "Remove filter Category: Brakes" });
    await userEvent.click(chip);
    await waitFor(() => expect(screen.queryByRole("button", { name: /Remove filter/ })).not.toBeInTheDocument());
  });

  it("should list what runs out soonest with the reason, and add it to the order list at the suggested quantity", async () => {
    serveDashboard();
    let body: unknown;
    server.use(
      http.post("/api/reorders", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ success: true, data: { id: "o1", sku: "SP-0003", partName: "Oil filter", qty: 34, status: "open", requestedBy: "u1", requestedByName: "Asha", onHand: 4, reorderAt: 10, createdAt: "", updatedAt: "" }, error: null, meta: null }, { status: 201 });
      }),
    );
    await openDashboard();
    const panel = screen.getByRole("region", { name: "Runs out soonest" });
    expect(within(panel).getByText("Before a delivery")).toBeInTheDocument();
    expect(within(panel).getByLabelText(/~2 days\. Using about 2\.4 a day/)).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: "Add Oil filter to the order list" }));
    await waitFor(() => expect(body).toEqual({ sku: "SP-0003", qty: 34 }));
    expect(await screen.findByText("Oil filter is on the order list")).toBeInTheDocument();
  });

  it("should rank the most used parts with value, trend and days of cover", async () => {
    serveDashboard();
    await openDashboard();
    const table = screen.getByRole("table", { name: /Most used parts/ });
    const row = within(table).getByRole("rowheader", { name: /Oil filter/ }).closest("tr")!;
    expect(within(row).getByText("62")).toBeInTheDocument();
    expect(within(row).getByText("₹7,316")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "More actions for Oil filter" })).toBeInTheDocument();
  });

  it("should say so in the chart card when nothing has been issued", async () => {
    serveDashboard({ dashboard: dashboardData({ byCategory: [], mostUsed: [], runsOutSoonest: [] }) });
    await openDashboard();
    expect(screen.getByRole("heading", { name: "Nothing issued yet" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No parts issued yet" })).toBeInTheDocument();
    expect(screen.getByText(/Nothing is running down/)).toBeInTheDocument();
  });

  it("should say nothing is waiting when there are no requests", async () => {
    serveDashboard({ summary: summary({ pendingRequests: 0, oldestPendingAt: null }), requests: [] });
    await openDashboard();
    expect(screen.getByText("Nothing is waiting for you.")).toBeInTheDocument();
    expect(screen.getByText("No requests waiting")).toBeInTheDocument();
  });

  it("should mark the row Approved at once, update the counts, and offer Undo", async () => {
    serveDashboard();
    server.use(http.post("/api/requests/R-1/approve", () => HttpResponse.json(decision("approved"))));
    await openDashboard();
    await approveR1();
    expect(await screen.findByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Asha. 1 request is waiting for you.")).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("Approved. Stock updated.");
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
  });

  it("should put the row and the counts back when Undo is pressed", async () => {
    serveDashboard();
    let undone = false;
    server.use(
      http.post("/api/requests/R-1/approve", () => HttpResponse.json(decision("approved"))),
      http.post("/api/requests/R-1/undo", () => {
        undone = true;
        return HttpResponse.json({ success: true, data: { id: "R-1", message: "ok" }, error: null, meta: null });
      }),
    );
    await openDashboard();
    await approveR1();
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(undone).toBe(true));
    expect(await screen.findByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Asha. 2 requests are waiting for you.")).toBeInTheDocument();
  });

  it("should roll the row back and show a danger alert when approving fails", async () => {
    serveDashboard();
    server.use(http.post("/api/requests/R-1/approve", () => failure("Only 1 in stock now. Not approved yet.", 409)));
    await openDashboard();
    await approveR1();
    expect(await screen.findByRole("alert")).toHaveTextContent("Only 1 in stock now. Not approved yet.");
    expect(screen.getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" })).toBeInTheDocument();
    expect(screen.queryByText("Approved")).not.toBeInTheDocument();
  });

  it("should show that a second approver is needed when the server says waiting", async () => {
    serveDashboard();
    server.use(http.post("/api/requests/R-1/approve", () => HttpResponse.json(decision("waiting", "pending"))));
    await openDashboard();
    await approveR1();
    expect(await screen.findByText("Awaiting second approval")).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Asha. 2 requests are waiting for you.")).toBeInTheDocument();
  });

  it("should open a dialog on Decline and send the reason with Decline request", async () => {
    serveDashboard();
    let body: unknown;
    server.use(
      http.post("/api/requests/R-1/decline", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(decision("rejected", "rejected"));
      }),
    );
    await openDashboard();
    await userEvent.click(screen.getByRole("button", { name: "Decline Brake pad set, front for Rahul Verma" }));
    const dialog = await screen.findByRole("dialog", { name: "Decline this request?" });
    await userEvent.type(within(dialog).getByLabelText("Reason (optional)"), "Not needed");
    await userEvent.click(within(dialog).getByRole("button", { name: "Decline request" }));
    expect(await screen.findByText("Declined")).toBeInTheDocument();
    expect(body).toEqual({ reason: "Not needed" });
  });

  it("should keep the other panels and offer Retry when the approvals panel fails", async () => {
    serveDashboard();
    let calls = 0;
    server.use(
      http.get("/api/requests", () => {
        calls += 1;
        return calls === 1
          ? failure("Can't load requests.")
          : HttpResponse.json({ success: true, data: [], error: null, meta: { page: 1, limit: 4, total: 0 } });
      }),
    );
    await openDashboard();
    expect(await screen.findByText("Can't load requests.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Runs out soonest" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No requests waiting")).toBeInTheDocument();
  });

  it("should show the empty store state with calm hints and a How it works list", async () => {
    serveDashboard({ summary: summary({ parts: 0, categories: 0, pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, labelsToPrint: 0, newPartsForLabels: 0 }) });
    await openDashboard().catch(() => undefined);
    expect(await screen.findByRole("heading", { name: "Your parts list is empty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add your first part" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import from an invoice" })).toBeInTheDocument();
    expect(screen.getByText("Scan to issue or receive")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Needs your approval" })).not.toBeInTheDocument();
  });

  it("should send a mechanic to the scanner instead of the dashboard", async () => {
    signIn("mechanic");
    renderApp("/dashboard");
    expect(await screen.findByRole("heading", { name: "Scan" })).toBeInTheDocument();
  });

  it("should put a Skip to main content link first and a labelled main landmark", async () => {
    serveDashboard();
    await openDashboard();
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });
});
