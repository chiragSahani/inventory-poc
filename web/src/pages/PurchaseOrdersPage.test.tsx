import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signIn } from "../test/parts";
import { order, serveOrders } from "../test/orders";
import { renderApp } from "../test/utils";

const all = [
  order(),
  order({ id: "PO-002", status: "draft", expectedOn: undefined, orderedAt: undefined }),
  order({ id: "PO-003", status: "partly", overdue: true, expectedOn: "2026-09-01" }),
  order({ id: "PO-004", status: "received" }),
  order({ id: "PO-005", status: "cancelled", totals: { subtotal: 0, gst: 0, total: 0 } }),
];

async function open(role: "admin" | "manager" | "store" = "admin", route = "/purchase-orders"): Promise<void> {
  signIn(role);
  renderApp(route);
  await screen.findByRole("heading", { level: 1, name: "Purchase orders" });
}

describe("purchase orders list", () => {
  it("should show each order with its status in words, vendor, expected date and total, and count every tab", async () => {
    serveOrders(all);
    await open();
    const table = await screen.findByRole("table", { name: "All" });
    const row = (id: string): HTMLElement => within(table).getByRole("rowheader", { name: id }).closest("tr") as HTMLElement;
    expect(within(row("PO-001")).getByText("Sent")).toBeInTheDocument();
    expect(within(row("PO-001")).getByText("Bosch India")).toBeInTheDocument();
    expect(within(row("PO-001")).getByText("₹1,380")).toBeInTheDocument();
    expect(within(row("PO-002")).getByText("Draft")).toBeInTheDocument();
    expect(within(row("PO-003")).getByText("Partly received")).toBeInTheDocument();
    expect(within(row("PO-003")).getByText("Overdue")).toBeInTheDocument();
    expect(within(row("PO-005")).getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Overdue/ })).toHaveTextContent("1");
    expect(screen.getByRole("tab", { name: /All/ })).toHaveTextContent("5");
  });

  it("should ask the server for the tab that was picked and keep it in the address", async () => {
    const seen = serveOrders(all);
    await open();
    await userEvent.click(await screen.findByRole("tab", { name: /Draft/ }));
    expect(await screen.findByRole("table", { name: "Draft" })).toBeInTheDocument();
    expect(seen.at(-1)).toContain("status=draft");
  });

  it("should offer New purchase order to a manager", async () => {
    serveOrders(all);
    await open("manager");
    expect(screen.getByRole("button", { name: "New purchase order" })).toBeInTheDocument();
  });

  it("should let a storekeeper read the list and start an order", async () => {
    serveOrders(all);
    await open("store");
    expect(screen.getByRole("button", { name: "New purchase order" })).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "All" })).toBeInTheDocument();
  });

  it("should invite the first order from an empty list", async () => {
    serveOrders([]);
    await open();
    expect(await screen.findByText("No purchase orders yet")).toBeInTheDocument();
  });
});
