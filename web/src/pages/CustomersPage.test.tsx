import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";
import type { Customer } from "../lib/customers";

const asha: Customer = { id: "c1", name: "Asha Traders", phone: "9876543210", gstin: "27ABCDE1234F1Z5", createdAt: "2026-10-01T00:00:00.000Z" };
const ravi: Customer = { id: "c2", name: "Ravi Motors", email: "ravi@motors.in", createdAt: "2026-10-02T00:00:00.000Z" };

const list = (items: Customer[], total = items.length): Response =>
  HttpResponse.json({ success: true, data: items, error: null, meta: { page: 1, limit: 25, total } });

async function open(role: "admin" | "manager" | "store" = "admin"): Promise<void> {
  signIn(role);
  renderApp("/customers");
  await screen.findByRole("heading", { level: 1, name: "Customers" });
}

describe("customers page", () => {
  it("should list the customers with their details when the page opens", async () => {
    server.use(http.get("/api/customers", () => list([asha, ravi])));
    await open();
    expect(await screen.findByText("2 customers")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Customers" });
    expect(within(table).getByRole("rowheader", { name: "Asha Traders" })).toBeInTheDocument();
    expect(within(table).getByText("9876543210")).toBeInTheDocument();
    expect(within(table).getByText("ravi@motors.in")).toBeInTheDocument();
  });

  it("should show the empty message when there are no customers", async () => {
    server.use(http.get("/api/customers", () => list([])));
    await open();
    expect(await screen.findByText("No customers yet. Add the people and companies you give parts to.")).toBeInTheDocument();
  });

  it("should send the search text to the server when typing", async () => {
    const seen: string[] = [];
    server.use(
      http.get("/api/customers", ({ request }) => {
        seen.push(new URL(request.url).search);
        return list([asha]);
      }),
    );
    await open();
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search customer name" }), "asha");
    await waitFor(() => expect(seen.some((s) => s.includes("q=asha"))).toBe(true));
  });

  it("should add a customer and refresh the list when the form is saved", async () => {
    let items = [asha];
    let posted: unknown = null;
    server.use(
      http.get("/api/customers", () => list(items)),
      http.post("/api/customers", async ({ request }) => {
        posted = await request.json();
        items = [...items, ravi];
        return HttpResponse.json({ success: true, data: ravi, error: null, meta: null }, { status: 201 });
      }),
    );
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Add customer" }));
    await userEvent.type(screen.getByLabelText(/Customer name/), "Ravi Motors");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add customer" }));
    expect(await screen.findByText("Added Ravi Motors")).toBeInTheDocument();
    expect(posted).toEqual({ name: "Ravi Motors" });
    expect(await screen.findByRole("rowheader", { name: "Ravi Motors" })).toBeInTheDocument();
  });

  it("should show the duplicate error next to the name when the customer already exists", async () => {
    server.use(
      http.get("/api/customers", () => list([asha])),
      http.post("/api/customers", () => failure("Customer already exists", 409)),
    );
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Add customer" }));
    await userEvent.type(screen.getByLabelText(/Customer name/), "Asha Traders");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add customer" }));
    expect(await screen.findByText("You already have a customer with this name.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("should give a manager the list to read, with no add, edit or remove", async () => {
    server.use(http.get("/api/customers", () => list([asha])));
    await open("manager");
    await screen.findByRole("table", { name: "Customers" });
    expect(screen.queryByRole("button", { name: /More actions/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add customer" })).not.toBeInTheDocument();
  });

  it("should not be open to the store", async () => {
    signIn("store");
    renderApp("/customers");
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Customers" })).not.toBeInTheDocument());
  });

  it("should remove a customer when the owner confirms", async () => {
    let removed = "";
    server.use(
      http.get("/api/customers", () => list([asha])),
      http.delete("/api/customers/:id", ({ params }) => {
        removed = String(params.id);
        return HttpResponse.json({ success: true, data: null, error: null, meta: null });
      }),
    );
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "More actions for Asha Traders" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove customer" }));
    await waitFor(() => expect(removed).toBe("c1"));
  });
});
