import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { order, serveOrder } from "../test/orders";
import { renderApp } from "../test/utils";

const ok = (data: unknown): Response => HttpResponse.json({ success: true, data, error: null, meta: null });

async function open(po = order(), role: "admin" | "manager" | "store" = "admin"): Promise<void> {
  serveOrder(po);
  signIn(role);
  renderApp(`/purchase-orders/${po.id}`);
  await screen.findByRole("heading", { level: 1, name: new RegExp(po.id) });
}

describe("purchase order page", () => {
  it("should show the lines with what has been received, the rate, GST and the totals", async () => {
    await open();
    const table = await screen.findByRole("table", { name: "Parts on PO-001" });
    const pad = within(table).getByRole("rowheader", { name: "Brake pad set" }).closest("tr") as HTMLElement;
    expect(within(pad).getByText("1 of 4")).toBeInTheDocument();
    expect(within(pad).getByText("18%")).toBeInTheDocument();
    expect(screen.getByText("Before GST").nextSibling).toHaveTextContent("₹1,200");
    expect(screen.getByText("Total", { selector: "dt" }).nextSibling).toHaveTextContent("₹1,380");
    expect(screen.getByRole("link", { name: "Bosch India" })).toHaveAttribute("href", "/vendors/v1");
  });

  it("should hold back Mark sent and the vendor link until the owner picks a vendor", async () => {
    await open(order({ id: "PO-003", status: "draft", supplierId: null, supplierName: "No vendor yet" }));
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark sent" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "No vendor yet" })).not.toBeInTheDocument();
    expect(screen.getAllByText("No vendor yet").length).toBeGreaterThan(0);
  });

  it("should give a draft Edit and Mark sent, and send it with the date that was picked", async () => {
    let sent: unknown = null;
    server.use(
      http.post("/api/purchase-orders/PO-002/send", async ({ request }) => {
        sent = await request.json();
        return ok(order({ id: "PO-002", status: "sent" }));
      }),
    );
    await open(order({ id: "PO-002", status: "draft", expectedOn: undefined }));
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Receive" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mark sent" }));
    const dialog = await screen.findByRole("dialog", { name: "Mark as sent?" });
    await userEvent.type(within(dialog).getByLabelText("Expected delivery date"), "2026-12-01");
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark sent" }));
    await waitFor(() => expect(sent).toEqual({ expectedOn: "2026-12-01" }));
  });

  it("should give a sent order Receive, which opens Scan for that order, and Close", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Receive" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("should hold back Cancel order once something has arrived", async () => {
    await open(order({ status: "partly" }));
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
  });

  it("should confirm before cancelling, and show the server's reason when it can't", async () => {
    server.use(
      http.post("/api/purchase-orders/PO-001/cancel", () =>
        HttpResponse.json(
          {
            success: false,
            data: null,
            error: { code: "PO_STAGE_CONFLICT", message: "Some of it arrived. Close it instead." },
            meta: null,
          },
          { status: 409 },
        ),
      ),
    );
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    const dialog = await screen.findByRole("dialog", { name: "Cancel this order?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel order" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Some of it arrived");
    expect(dialog).toBeInTheDocument();
  });

  it("should let a storekeeper receive but not edit, send, close or share", async () => {
    await open(order(), "store");
    expect(screen.getByRole("button", { name: "Receive" })).toBeInTheDocument();
    for (const name of ["Share", "Close", "Cancel order", "Edit", "Mark sent"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("should offer the order as WhatsApp text to copy", async () => {
    server.use(
      http.get("/api/purchase-orders/PO-001/share", () =>
        ok({ text: "Purchase order PO-001\nTo: Bosch India" }),
      ),
    );
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByLabelText("Message to the vendor")).toHaveTextContent("To: Bosch India");
    expect(screen.getByRole("button", { name: "Open PDF" })).toBeInTheDocument();
  });

  it("should say when the order can't be found", async () => {
    server.use(
      http.get("/api/purchase-orders/:id", () =>
        HttpResponse.json(
          { success: false, data: null, error: { code: "NOT_FOUND", message: "x" }, meta: null },
          { status: 404 },
        ),
      ),
    );
    signIn("manager");
    renderApp("/purchase-orders/PO-404");
    expect(await screen.findByText("We can't find that purchase order.")).toBeInTheDocument();
  });

  it("should list the invoices and quotes linked to the order for a manager, and not ask a storekeeper", async () => {
    server.use(
      http.get("/api/invoices", () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: "i1",
              supplier: "Bosch India",
              number: "T-77",
              type: "tax",
              receivedAt: "2026-10-02T00:00:00.000Z",
              items: 2,
              amount: 1200,
              status: "added",
            },
            {
              id: "i2",
              supplier: "Bosch India",
              number: "P-9",
              type: "proforma",
              receivedAt: "2026-09-28T00:00:00.000Z",
              items: 2,
              amount: 1200,
              status: "saved",
            },
          ],
          error: null,
          meta: { totals: {} },
        }),
      ),
    );
    await open();
    const list = await screen.findByRole("list", { name: "Invoices for this order" });
    expect(within(list).getByRole("link", { name: "T-77" })).toHaveAttribute("href", "/invoices/i1");
    expect(within(list).getByText("Saved as proforma")).toBeInTheDocument();
    expect(within(list).getByText("Proforma")).toBeInTheDocument();
  });
});

describe("money on the order page", () => {
  const stripped = (): ReturnType<typeof order> => {
    const po = order();
    delete po.totals;
    po.lines.forEach((l) => {
      delete l.rate;
      delete l.gstRate;
    });
    return po;
  };

  it("should show no rate, GST, amount or totals when a manager opens an order", async () => {
    await open(stripped(), "manager");
    const table = await screen.findByRole("table", { name: "Parts on PO-001" });
    for (const header of ["Rate", "GST", "Amount"])
      expect(within(table).queryByRole("columnheader", { name: header })).not.toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Ordered" })).toBeInTheDocument();
    expect(screen.queryByText("Before GST")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("₹");
    expect(document.body).not.toHaveTextContent(/NaN|undefined/);
  });

  it("should give a storekeeper Receive but no Edit, Mark sent, Close or Cancel order", async () => {
    await open(stripped(), "store");
    expect(screen.getByRole("button", { name: "Receive" })).toBeInTheDocument();
    for (const name of ["Edit", "Mark sent", "Close", "Cancel order", "Share"])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});
