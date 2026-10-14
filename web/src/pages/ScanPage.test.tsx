import { fireEvent, within, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { listOf, signIn } from "../test/parts";
import { renderApp } from "../test/utils";
import { ok, part, serve, todayRow } from "../test/scan";

const field = (): HTMLInputElement => screen.getByLabelText("Part code") as HTMLInputElement;
const qtyBox = (): HTMLInputElement => screen.getByRole("textbox", { name: "Quantity" }) as HTMLInputElement;

async function open(role: "store" | "admin" | "manager" | "mechanic" = "store"): Promise<void> {
  signIn(role);
  renderApp("/scan");
  await screen.findByLabelText("Part code");
}
async function scan(code: string): Promise<void> {
  await userEvent.type(field(), `${code}{Enter}`);
}

beforeEach(() => localStorage.clear());
afterEach(() => setOnline(true));

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
}

describe("small and big parts", () => {
  it("should put the cursor in the quantity, selected, and say to count, for a small part", async () => {
    serve(part({ tracking: "bulk" }));
    await open();
    await scan("SP-0001");
    expect(await screen.findByText("Small part: count how many you are taking and enter it.")).toBeInTheDocument();
    await waitFor(() => expect(qtyBox()).toHaveFocus());
    // The number is selected, so typing replaces the 1 instead of making 17.
    await userEvent.keyboard("7");
    expect(qtyBox()).toHaveValue("7");
  });

  it("should not prompt for a count on a big part", async () => {
    serve(part({ tracking: "serial" }));
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.queryByText(/Small part: count/)).not.toBeInTheDocument();
    expect(qtyBox()).not.toHaveFocus();
  });
});

describe("scan page", () => {
  it("should show the scanner ready, focus the code field and an empty result card", async () => {
    serve();
    await open();
    expect(field()).toHaveFocus();
    expect(screen.getByText("Ready to scan")).toBeInTheDocument();
    expect(screen.getByText("Scan a part to see it here")).toBeInTheDocument();
    expect(screen.getByText("Nothing scanned yet today.")).toBeInTheDocument();
  });

  it("should look the part up when a code is typed and Enter is pressed", async () => {
    serve();
    await open();
    await scan("sp-0001");
    expect(await screen.findByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
    expect(screen.getByText(/Rack R2-B4/)).toBeInTheDocument();
    expect(screen.getByText("Reorder at 4")).toBeInTheDocument();
    expect(screen.getByRole("meter")).toBeInTheDocument();
    expect(screen.getByText("In stock")).toBeInTheDocument();
    expect(field()).toHaveValue("");
  });

  it("should look the part up when a scanner burst ends in Enter while focus is elsewhere", async () => {
    serve();
    await open();
    document.body.focus();
    for (const key of ["S", "P", "-", "0", "0", "0", "1", "Enter"]) fireEvent.keyDown(document.body, { key });
    expect(await screen.findByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
  });

  it("should not take keys while a text field other than the code field has focus", async () => {
    serve();
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    await userEvent.click(qtyBox());
    for (const key of ["S", "P", "-", "0", "0", "0", "2", "Enter"]) fireEvent.keyDown(qtyBox(), { key });
    expect(screen.getByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
    expect(screen.getByText("Paused. Click here or press / to resume")).toBeInTheDocument();
  });

  it("should add 1 to the quantity when the same code is scanned again within 5 seconds", async () => {
    serve();
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(qtyBox()).toHaveValue("1");
    await scan("SP-0001");
    expect(qtyBox()).toHaveValue("2");
    await scan("SP-0001");
    expect(qtyBox()).toHaveValue("3");
  });

  it("should cap the quantity at what is on hand and say so", async () => {
    serve(part({ onHand: 3 }));
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    const more = screen.getByRole("button", { name: "Increase quantity" });
    await userEvent.click(more);
    await userEvent.click(more);
    expect(qtyBox()).toHaveValue("3");
    expect(more).toBeDisabled();
    expect(screen.getByText("Only 3 on hand.")).toBeInTheDocument();
  });

  it("should issue to the chosen customer, name the button after the result, then undo", async () => {
    const seen = serve();
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.getByRole("button", { name: "Issue 1" })).toBeDisabled();
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByRole("status")).toHaveTextContent("2 × Brake pad set, front issued to Rahul Verma");
    expect(seen.issued).toEqual([{ sku: "SP-0001", qty: 2, customerId: "c1" }]);
    expect(field()).toHaveFocus();
    expect(await screen.findByText("1 issued · 0 received today")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(seen.cancelled).toEqual(["R-0001"]));
    expect(await screen.findByText("Nothing scanned yet today.")).toBeInTheDocument();
  });

  it("should keep Issue disabled until a customer is chosen, and remember the choice", async () => {
    serve();
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.queryByLabelText("Issue to")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Issue 1" })).toBeDisabled();
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    expect(screen.getByRole("button", { name: "Issue 1 to Rahul Verma" })).toBeEnabled();
    expect(localStorage.getItem("scan.customer")).toBe("c1");
  });

  it("should let only the owner add a new customer while scanning", async () => {
    serve();
    await open();
    await scan("SP-0001");
    const customer = await screen.findByLabelText("Customer");
    await waitFor(() => expect(customer).toHaveTextContent("Rahul Verma"));
    expect(customer).not.toHaveTextContent("Add a new customer");
  });

  it("should add a new customer first and then issue to it when Add a new customer is chosen", async () => {
    const seen = serve();
    await open("admin");
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Add a new customer");
    const confirmButton = screen.getByRole("button", { name: "Issue 1" });
    expect(confirmButton).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Customer name/), "Asha Traders");
    await userEvent.type(screen.getByLabelText("Phone"), "9876543210");
    await userEvent.click(screen.getByRole("button", { name: "Issue 1 to Asha Traders" }));
    await waitFor(() => expect(seen.issued).toEqual([{ sku: "SP-0001", qty: 1, customerId: "c-new" }]));
    expect(seen.customers).toEqual([{ name: "Asha Traders", phone: "9876543210" }]);
  });

  it("should show the duplicate customer error and not issue when the new name already exists", async () => {
    const seen = serve();
    server.use(http.post("/api/customers", () => failure("A customer with this name already exists", 409)));
    await open("admin");
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Add a new customer");
    await userEvent.type(screen.getByLabelText(/Customer name/), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Issue 1 to Rahul Verma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A customer with this name already exists");
    expect(seen.issued).toEqual([]);
  });

  it("should keep the customer and vendor in a queued entry when saved offline", async () => {
    serve();
    await open();
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    setOnline(false);
    await userEvent.click(screen.getByRole("button", { name: "Issue 1 to Rahul Verma" }));
    await waitFor(() => expect(localStorage.getItem("scan.queue")).toContain('"customerId":"c1"'));
  });

  it("should confirm with Ctrl+Enter", async () => {
    const seen = serve();
    await open();
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() => expect(seen.issued).toHaveLength(1));
  });

  it("should switch between Issue and Receive with Alt+R and Alt+I for the store", async () => {
    serve();
    await open();
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    expect(group).toBeInTheDocument();
    fireEvent.keyDown(window, { code: "KeyR", altKey: true });
    expect(screen.getByRole("radio", { name: "Receive" })).toBeChecked();
    expect(localStorage.getItem("scan.mode")).toBe("receive");
    fireEvent.keyDown(window, { code: "KeyI", altKey: true });
    expect(screen.getByRole("radio", { name: "Issue" })).toBeChecked();
  });

  it("should show the store both sides, each saying what it does", async () => {
    serve();
    await open();
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    expect(within(group).getByText("Stock out")).toBeInTheDocument();
    expect(within(group).getByText("Stock in")).toBeInTheDocument();
    expect(within(group).getByText("Parts leave the store for a person or a job.")).toBeInTheDocument();
  });

  it("should let the owner scan, with stock moving as soon as they confirm", async () => {
    serve();
    await open("admin");
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    expect(within(group).getByText("Stock out")).toBeInTheDocument();
    expect(within(group).getByText("Stock in")).toBeInTheDocument();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.getByLabelText("Customer")).toBeInTheDocument();
    expect(screen.getByText(/Stock goes out as soon as you confirm\./)).toBeInTheDocument();
  });

  it("should tell a manager that the owner approves their scan", async () => {
    serve();
    await open("manager");
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.getByText(/The owner approves this before the stock goes out\./)).toBeInTheDocument();
  });

  it("should send a delivery for approval, and say no stock has moved yet", async () => {
    serve();
    let body: unknown = null;
    server.use(http.post("/api/issue-requests", async ({ request }) => ((body = await request.json()), ok({ id: "R-0009", status: "pending", partName: "Brake pad set, front", stock: 10, usualWeek: 0, unusual: false, message: "Receipt R-0009 sent for approval." }))));
    await open();
    await userEvent.click(screen.getByRole("radio", { name: "Receive" }));
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    fireEvent.change(qtyBox(), { target: { value: "24" } });
    expect(screen.getByRole("button", { name: "Receive 24" })).toBeDisabled();
    await userEvent.selectOptions(await screen.findByLabelText("From vendor"), "Lohia Corp");
    await userEvent.click(screen.getByRole("button", { name: "Receive 24" }));
    expect(await screen.findByRole("status")).toHaveTextContent("R-0009 sent for approval: 24 × Brake pad set, front to stock in");
    expect(body).toEqual({ sku: "SP-0001", qty: 24, supplierId: "v1", kind: "receive" });
  });

  it("should send a delivery for a purchase order for approval, with the order number", async () => {
    serve();
    let body: unknown = null;
    server.use(
      http.get("/api/purchase-orders/PO-001", () =>
        ok({ id: "PO-001", supplierId: "v1", supplierName: "Bosch India", status: "sent", overdue: false, totals: { subtotal: 0, gst: 0, total: 0 }, createdAt: "2026-10-01T00:00:00.000Z", lines: [{ sku: "SP-0001", name: "Brake pad set, front", qty: 24, receivedQty: 4 }] }),
      ),
      http.post("/api/issue-requests", async ({ request }) => {
        body = await request.json();
        return ok({ id: "R-0010", status: "pending", partName: "Brake pad set, front", stock: 10, usualWeek: 0, unusual: false, message: "sent" });
      }),
    );
    signIn("store");
    renderApp("/scan?po=PO-001");
    await screen.findByLabelText("Part code");
    expect(await screen.findByText("Receiving for PO-001 · Bosch India")).toBeInTheDocument();
    expect(screen.getByText("Brake pad set, front: 4 of 24")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Receive" })).toBeChecked();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.queryByLabelText("From vendor", { selector: "select" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Bosch India").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: /^Receive/ }));
    await waitFor(() => expect(body).toEqual({ sku: "SP-0001", qty: 1, ref: "PO-001", kind: "receive" }));
  });

  it("should let a mechanic look a part up but not change stock", async () => {
    serve();
    await open("mechanic");
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.getByText("Only the store scans stock in and out. Ask the store.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Issue|^Receive/ })).not.toBeInTheDocument();
  });

  it("should show a warning with the code when no part matches", async () => {
    serve();
    await open();
    await scan("acc-xx-0001");
    expect(await screen.findByRole("alert")).toHaveTextContent("No part has the code ACC-XX-0001.");
  });

  it("should show Out of stock instead of an issue button when nothing is on hand", async () => {
    serve(part({ onHand: 0 }));
    await open();
    await scan("SP-0001");
    expect(await screen.findByRole("alert")).toHaveTextContent("Out of stock. 0 on hand.");
    expect(screen.queryByRole("button", { name: /^Issue/ })).not.toBeInTheDocument();
  });

  it("should keep the result and the quantity and show an error when saving fails", async () => {
    serve();
    server.use(http.post("/api/issue-requests", () => failure("Only 1 × Brake pad set, front available", 409)));
    await open();
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only 1 × Brake pad set, front available");
    expect(qtyBox()).toHaveValue("2");
    expect(screen.getByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
  });
});

async function pickMechanicAndMore(): Promise<void> {
  await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
  await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
}

describe("scan page states", () => {
  it("should offer Add as new part and Try again for an unknown code when the person can add parts", async () => {
    serve();
    server.use(http.get("/api/parts", () => HttpResponse.json(listOf([], 0))));
    await open("admin");
    await scan("acc-xx-0001");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No part has the code ACC-XX-0001.");
    await userEvent.click(screen.getByRole("button", { name: "Add as new part" }));
    expect(await screen.findByRole("textbox", { name: "Part code" })).toHaveValue("ACC-XX-0001");
    expect(screen.getByRole("heading", { level: 1, name: "Add new part" })).toBeInTheDocument();
  });

  it("should only offer Try again to the store, and clear the result and refocus the field", async () => {
    serve();
    await open();
    await scan("ACC-XX-0001");
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Add as new part" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Scan a part to see it here")).toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("should offer Request reorder and Switch to Receive instead of a disabled button when out of stock", async () => {
    serve(part({ onHand: 0 }));
    await open();
    await scan("SP-0001");
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Switch to Receive" }));
    expect(screen.getByRole("radio", { name: "Receive" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Receive 1" })).toBeInTheDocument();
  });

  it("should tell the owner when Request reorder is pressed, and say what was asked for", async () => {
    serve(part({ onHand: 0 }));
    let body: unknown;
    server.use(
      http.post("/api/reorders", async ({ request }) => {
        body = await request.json();
        return ok({ id: "r1", sku: "SP-0001", qty: 9, status: "open" }, null);
      }),
    );
    await open();
    await scan("SP-0001");
    await userEvent.click(await screen.findByRole("button", { name: "Request reorder" }));
    expect(await screen.findByText(/The owner has been told: 9 requested\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reorder requested" })).toBeDisabled();
    expect(body).toEqual({ sku: "SP-0001" });
  });

  it("should say so and let the store try again when the owner could not be told", async () => {
    serve(part({ onHand: 0 }));
    server.use(http.post("/api/reorders", () => failure("Part not found.", 404)));
    await open();
    await scan("SP-0001");
    await userEvent.click(await screen.findByRole("button", { name: "Request reorder" }));
    expect(await screen.findByText("Couldn't tell the owner. Part not found.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request reorder" })).toBeEnabled();
  });

  it("should add a low stock line to the toast when the issue leaves the part low", async () => {
    serve();
    let reads = 0;
    server.use(
      http.get("/api/parts/by-code/:code", () => {
        reads += 1;
        return ok(part({ onHand: reads === 1 ? 3 : 1 }));
      }),
    );
    await open();
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Brake pad set, front is now low (1 left).",
    );
  });

  it("should send an Idempotency-Key and keep it when the same entry is retried after the connection drops", async () => {
    serve();
    const keys: (string | null)[] = [];
    let attempts = 0;
    server.use(
      http.post("/api/issue-requests", ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        attempts += 1;
        if (attempts === 1) return HttpResponse.error();
        return ok({ id: "R-0001", status: "approved", partName: "Brake pad set, front", message: "ok" });
      }),
    );
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    await pickMechanicAndMore();
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save. Check your connection and try again.");
    expect(qtyBox()).toHaveValue("2");
    expect(screen.getByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("status")).toHaveTextContent("2 × Brake pad set, front issued to Rahul Verma");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("should use a new key when the quantity changes after a failure", async () => {
    serve();
    const keys: (string | null)[] = [];
    server.use(
      http.post("/api/issue-requests", ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        return keys.length === 1
          ? HttpResponse.error()
          : ok({ id: "R-0001", status: "approved", partName: "Brake pad set, front", message: "ok" });
      }),
    );
    await open();
    await scan("SP-0001");
    await pickMechanicAndMore();
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await userEvent.click(screen.getByRole("button", { name: "Issue 3 to Rahul Verma" }));
    await screen.findByRole("status");
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("should queue a movement while offline, show Waiting to sync, and send it when the connection returns", async () => {
    const seen = serve();
    const keys: (string | null)[] = [];
    server.use(
      http.post("/api/issue-requests", ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        seen.rows.unshift(todayRow({ id: "R-0009" }));
        return ok({ id: "R-0009", status: "approved", partName: "Brake pad set, front", message: "ok" });
      }),
    );
    await open();
    await scan("SP-0001");
    await pickMechanicAndMore();
    setOnline(false);
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByText("Waiting to sync")).toBeInTheDocument();
    expect(keys).toHaveLength(0);
    expect(screen.getByText(/1 waiting to sync/)).toBeInTheDocument();
    expect(localStorage.getItem("scan.queue")).toContain("SP-0001");

    setOnline(true);
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(keys).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Waiting to sync")).not.toBeInTheDocument());
    expect(screen.getByText("Issued")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("scan.queue") ?? "[]")).toEqual([]);
  });

  it("should drop a queued movement the server refuses and mark it Not saved", async () => {
    serve();
    server.use(http.post("/api/issue-requests", () => failure("Only 1 × Brake pad set, front available", 409)));
    await open();
    await scan("SP-0001");
    await pickMechanicAndMore();
    setOnline(false);
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    await screen.findByText("Waiting to sync");
    setOnline(true);
    fireEvent(window, new Event("online"));
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss 2 × Brake pad set, front" }));
    expect(screen.queryByText("Not saved")).not.toBeInTheDocument();
  });

  it("should disable the confirm button while a save is running", async () => {
    serve();
    server.use(
      http.post("/api/issue-requests", async () => {
        await new Promise((r) => setTimeout(r, 150));
        return ok({ id: "R-0001", status: "approved", partName: "Brake pad set, front", message: "ok" });
      }),
    );
    await open();
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Customer"), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Issue 1 to Rahul Verma" }));
    const busy = screen.getByRole("button", { name: "Issue 1 to Rahul Verma" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    await screen.findByRole("status");
  });
});

describe("today's list", () => {
  it("should show what was recorded earlier today when the page opens, with the day's totals", async () => {
    const seen = serve();
    seen.rows = [
      todayRow({ id: "R-0003", pending: true, at: new Date(Date.now() - 60_000).toISOString() }),
      todayRow({ id: "R-0002", at: new Date(Date.now() - 3_600_000).toISOString() }),
      todayRow({ id: "mv9", kind: "received", who: "you", qty: 24, at: new Date(Date.now() - 7_200_000).toISOString() }),
    ];
    await open();
    expect(await screen.findByText("1 issued · 1 received today · 1 awaiting approval")).toBeInTheDocument();
    expect(screen.getByText("Awaiting approval")).toBeInTheDocument();
    expect(screen.getByText("Received")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
  });

  it("should not offer Undo on stock that was added: the approver takes it back from Requests", async () => {
    const seen = serve();
    seen.rows = [todayRow({ id: "mv1", kind: "received", who: "you", qty: 5 })];
    await open();
    await screen.findByText("Brake pad set, front", { selector: "p" });
    expect(screen.queryByRole("button", { name: "Undo 5 × Brake pad set, front" })).not.toBeInTheDocument();
  });
});
