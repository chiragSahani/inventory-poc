import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { dashboardData, serveDashboard } from "../test/dashboard";
import { signIn } from "../test/parts";
import { serve as serveScan } from "../test/scan";
import { renderApp } from "../test/utils";
import type { Dashboard } from "../lib/insights";

// What the server answers a manager: every money figure is left out.
const operational = (): Dashboard => {
  const d = dashboardData();
  delete d.kpis.stockValue;
  delete d.kpis.consumption;
  delete d.byCategory;
  d.health = { inStock: { parts: 6 }, low: { parts: 5 }, out: { parts: 2 }, notMoving: { parts: 1 } };
  d.mostUsed.forEach((row) => delete row.value);
  return d;
};

async function openAs(role: "admin" | "manager"): Promise<void> {
  signIn(role);
  renderApp("/dashboard");
  await screen.findByRole("link", { name: /Parts to reorder/ });
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
}

describe("manager dashboard", () => {
  it("should show only operational cards and no rupee amounts when a manager opens it", async () => {
    serveDashboard({ dashboard: operational() });
    await openAs("manager");
    for (const name of [/Parts in store/, /Parts to reorder/, /Requests waiting/]) expect(screen.getByRole("link", { name })).toBeInTheDocument();
    for (const name of [/Stock value/, /Consumption this month/]) expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    for (const name of ["Consumption by category", "Stock health"]) expect(screen.queryByRole("heading", { level: 2, name })).not.toBeInTheDocument();
    for (const name of ["Runs out soonest", "Needs your approval", "Most used parts"]) expect(screen.getByRole("heading", { level: 2, name: new RegExp(name) })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Value" })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("₹");
    expect(document.body).not.toHaveTextContent(/NaN|undefined/);
  });

  it("should not offer Refresh figures to a manager", async () => {
    serveDashboard({ dashboard: operational() });
    await openAs("manager");
    expect(screen.queryByRole("button", { name: "Refresh figures" })).not.toBeInTheDocument();
  });

  it("should show the money cards and charts when the owner opens it", async () => {
    serveDashboard();
    await openAs("admin");
    expect(screen.getByRole("link", { name: /Stock value/ })).toHaveTextContent("₹17.4L");
    expect(screen.getByRole("link", { name: /Consumption this month/ })).toBeInTheDocument();
    for (const name of ["Consumption by category", "Stock health"]) expect(screen.getByRole("heading", { level: 2, name: new RegExp(name) })).toBeInTheDocument();
  });

  it("should send a storekeeper to the scanner when they open the dashboard", async () => {
    serveScan();
    serveDashboard();
    signIn("store");
    renderApp("/dashboard");
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Dashboard" })).not.toBeInTheDocument());
    expect(await screen.findByLabelText("Part code")).toBeInTheDocument();
  });
});
