import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Role } from "../../lib/auth";
import { Sidebar } from "../ui/Sidebar";

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
});

// The shared setup answers "min-width: 900px" only. This one also answers the 1200px query.
function setWide(wide: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("prefers-reduced-motion") || query.includes("min-width: 900px") || (wide && query.includes("min-width: 1200px")),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function open(role: Role = "admin", counts = { requests: 6, lowStock: 14 }): void {
  render(
    <MemoryRouter initialEntries={["/requests"]}>
      <Sidebar user={{ name: "Asha Rao", role }} counts={counts} onSignOut={() => undefined} />
      <input aria-label="Search" />
    </MemoryRouter>,
  );
}

describe("sidebar", () => {
  it("should remember a collapse and start collapsed next time, expanded by default", async () => {
    setWide(true);
    open();
    const toggle = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("aria-controls", "app-sidebar");
    await userEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("sidebar:collapsed")).toBe("1");
    expect(document.querySelector("[aria-live='polite']")).toHaveTextContent("Sidebar collapsed");
  });

  it("should start collapsed when it was saved collapsed, and below 1200px", () => {
    setWide(true);
    localStorage.setItem("sidebar:collapsed", "1");
    open();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
  });

  it("should toggle with [ and Ctrl+B, but ignore [ while typing in a field", async () => {
    setWide(true);
    open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("textbox", { name: "Search" }));
    await user.keyboard("[[");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    await user.click(document.body);
    await user.keyboard("[[");
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    await user.keyboard("{Control>}b{/Control}");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
  });

  it("should keep every label and count readable when collapsed", () => {
    setWide(false);
    open();
    expect(screen.getByRole("link", { name: "Requests, 6 waiting" })).toHaveAttribute("href", "/requests");
    expect(screen.getByRole("link", { name: "Low stock, 14 low" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Requests, 6 waiting" })).toHaveAttribute("aria-current", "page");
  });

  it("should show 99+ on a collapsed badge but read the real number", () => {
    setWide(false);
    open("admin", { requests: 120, lowStock: 0 });
    const link = screen.getByRole("link", { name: "Requests, 120 waiting" });
    expect(link).toHaveTextContent("99+");
  });

  it("should show the labels and count pills when expanded", () => {
    setWide(true);
    open();
    const link = screen.getByRole("link", { name: "Requests, 6 waiting" });
    expect(within(link).getByText("6")).toBeInTheDocument();
    expect(screen.getByText("Inventory")).toBeVisible();
    expect(screen.getByText("Admin")).toBeVisible();
  });

  it("should show a tooltip with the count on keyboard focus and close it with Escape", async () => {
    setWide(false);
    open();
    const user = userEvent.setup();
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Expand sidebar · [");
    await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Dashboard");
    await user.tab();
    await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Requests · 6 waiting");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("should leave customers, vendors, stock count and reports out for the store, and stock count and reports for a manager", () => {
    setWide(true);
    open("store");
    for (const name of ["Customers", "Vendors", "Stock count", "Reports"]) expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    cleanup();
    open("manager");
    for (const name of ["Stock count", "Reports"]) expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vendors" })).toBeInTheDocument();
  });

  it("should list Customers in a Sales group between Inventory and Purchasing for a manager", () => {
    setWide(true);
    open("manager");
    const labels = screen.getAllByText(/^(Inventory|Sales|Purchasing)$/).map((n) => n.textContent);
    expect(labels).toEqual(["Inventory", "Sales", "Purchasing"]);
    const sales = screen.getByRole("list", { name: "Sales" });
    expect(within(sales).getByRole("link", { name: "Customers" })).toHaveAttribute("href", "/customers");
  });

  it("should hide the Admin group, not disable it, for roles with nothing in it", () => {
    setWide(true);
    open("store", { requests: 0, lowStock: 14 });
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Invoices" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Scan" })).toBeInTheDocument();
  });

  it("should open the account menu from the user block with Sign out last", async () => {
    setWide(true);
    open();
    await userEvent.click(screen.getByRole("button", { name: /Asha Rao, Owner/ }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Profile & settings", "Keyboard shortcuts", "Sign out"]);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Asha Rao, Owner/ })).toHaveFocus();
  });
});
