import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { order } from "../test/orders";
import { renderApp } from "../test/utils";

const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

const overview = {
  supplier: { id: "v1", name: "Bosch India", contactName: "Ravi Kumar", email: "ravi@bosch.example", paymentTerms: "30 days", gstin: "27ABCDE1234F1Z5", leadDays: 5, blacklisted: false },
  stats: { openOrders: 2, avgLeadDays: 6.5, onTimePct: 80, spendThisYear: 125000 },
  parts: [{ sku: "SP-1", name: "Brake pad set", supplierPartNo: "B-100", lastCost: 250 }],
  orders: [order()],
  invoices: [{ id: "i1", number: "INV-77", type: "tax", status: "posted", receivedAt: "2026-09-20T00:00:00.000Z" }],
};

async function open(role: "admin" | "manager" | "store" = "admin", data: unknown = overview): Promise<void> {
  server.use(
    http.get("/api/suppliers/v1/overview", () => ok(data)),
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
  );
  signIn(role);
  renderApp("/vendors/v1");
  await screen.findByRole("heading", { level: 1, name: /Bosch India/ });
}

describe("vendor page", () => {
  it("should show the stats, contact details, parts with supplier part numbers, orders and invoices", async () => {
    await open();
    expect(screen.getByText("Open orders").parentElement).toHaveTextContent("2");
    expect(screen.getByText("Average lead time").parentElement).toHaveTextContent("6.5 days");
    expect(screen.getByText("On time").parentElement).toHaveTextContent("80%");
    expect(screen.getByText("Spend this year").parentElement).toHaveTextContent("₹1,25,000");
    expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
    expect(screen.getByText("30 days")).toBeInTheDocument();
    const parts = screen.getByRole("table", { name: "Parts from this vendor" });
    expect(within(parts).getByText("B-100")).toBeInTheDocument();
    expect(within(parts).getByText("₹250")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Orders to this vendor" })).getByRole("link", { name: "PO-001" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "INV-77" })).toHaveAttribute("href", "/invoices/i1");
  });

  it("should start a purchase order for this vendor", async () => {
    await open();
    expect(screen.getByRole("button", { name: "New purchase order" })).toBeInTheDocument();
  });

  it("should say nothing about numbers it doesn't have", async () => {
    await open("manager", { ...overview, stats: { openOrders: 0, avgLeadDays: null, onTimePct: null, spendThisYear: 0 }, parts: [], orders: [], invoices: [] });
    expect(screen.getByText("No orders yet.")).toBeInTheDocument();
    expect(screen.getByText("No parts are linked to this vendor yet.")).toBeInTheDocument();
  });

  it("should not be open to the store", async () => {
    server.use(http.get("/api/suppliers/v1/overview", () => ok(overview)));
    signIn("store");
    renderApp("/vendors/v1");
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Bosch India" })).not.toBeInTheDocument());
  });

  it("should say when the vendor can't be found", async () => {
    server.use(http.get("/api/suppliers/v1/overview", () => HttpResponse.json({ success: false, data: null, error: { code: "NOT_FOUND", message: "x" }, meta: null }, { status: 404 })));
    signIn("manager");
    renderApp("/vendors/v1");
    expect(await screen.findByText("We can't find that vendor.")).toBeInTheDocument();
  });
});

describe("money on the vendor page", () => {
  it("should hide spend, last cost and order totals when a manager opens a vendor", async () => {
    const stats = { openOrders: 2, avgLeadDays: 6.5, onTimePct: 80 };
    await open("manager", { ...overview, stats, parts: [{ sku: "SP-1", name: "Brake pad set", supplierPartNo: "B-100" }], orders: [order({ totals: undefined })] });
    expect(screen.queryByText("Spend this year")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Last cost" })).not.toBeInTheDocument();
    expect(screen.getByText("B-100")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("₹");
    expect(document.body).not.toHaveTextContent(/NaN|undefined/);
  });
});
