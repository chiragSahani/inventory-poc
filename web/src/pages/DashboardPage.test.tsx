import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { decision, failure, serveDashboard, summary } from "../test/dashboard";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

const approveR1 = (): Promise<void> =>
  userEvent.click(screen.getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" }));

async function openDashboard(): Promise<void> {
  signIn("admin");
  renderApp("/dashboard");
  await screen.findByRole("link", { name: /Parts in the list/ });
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
}

describe("dashboard", () => {
  it("should show the greeting, the four stats in Indian grouping, and the four panels", async () => {
    serveDashboard();
    await openDashboard();
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Asha. 2 requests are waiting for you.")).toBeInTheDocument();
    const waiting = screen.getByRole("link", { name: /Waiting for approval/ });
    expect(waiting).toHaveAttribute("href", "/requests");
    expect(waiting).toHaveTextContent("Oldest is 3 hours old");
    expect(screen.getByRole("link", { name: /Low stock \d/ })).toHaveTextContent("1 are out of stock");
    expect(screen.getByRole("link", { name: /Parts in the list/ })).toHaveTextContent("1,248");
    expect(screen.getByRole("link", { name: /Parts in the list/ })).toHaveTextContent("Across 12 categories");
    expect(screen.getByRole("link", { name: /Labels to print/ })).toHaveTextContent("From 4 new parts");
    for (const name of ["Recent movements", "Low stock", "Invoice inbox"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByText("Proforma")).toBeInTheDocument();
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

  it("should keep the other panels and offer Retry when one panel fails", async () => {
    serveDashboard();
    let calls = 0;
    server.use(
      http.get("/api/stock/low", () => {
        calls += 1;
        return calls === 1
          ? failure("Can't load low stock.")
          : HttpResponse.json({ success: true, data: [], error: null, meta: { page: 1, limit: 4, total: 0 } });
      }),
    );
    await openDashboard();
    expect(await screen.findByText("Can't load low stock.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recent movements" })).toBeInTheDocument();
    expect(screen.getByText("Issued to Rahul Verma · 1 min ago")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Nothing needs ordering")).toBeInTheDocument();
  });

  it("should show the empty store state with calm hints and a How it works list", async () => {
    serveDashboard({ summary: summary({ parts: 0, categories: 0, pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, labelsToPrint: 0, newPartsForLabels: 0 }) });
    await openDashboard().catch(() => undefined);
    expect(await screen.findByRole("heading", { name: "Your parts list is empty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add your first part" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import from an invoice" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Waiting for approval/ })).toHaveTextContent("Nothing to approve");
    expect(screen.getByRole("link", { name: /Parts in the list/ })).toHaveTextContent("Add your first part");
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
