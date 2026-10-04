import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";
import type { ScanPart } from "../lib/scan";

const part = (overrides: Partial<ScanPart> = {}): ScanPart => ({
  sku: "SP-0001",
  name: "Brake pad set, front",
  rack: "R2-B4",
  category: "Brakes",
  onHand: 10,
  reorderAt: 4,
  pendingRequests: [],
  ...overrides,
});
const ok = (data: unknown, meta: unknown = null): Response => HttpResponse.json({ success: true, data, error: null, meta });

function serve(found: ScanPart | null = part()): { issued: unknown[]; cancelled: string[] } {
  const seen = { issued: [] as unknown[], cancelled: [] as string[] };
  server.use(
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 })),
    http.get("/api/parts/by-code/:code", ({ params }) =>
      found && String(params.code).toUpperCase() === found.sku ? ok(found) : failure(`No part has the code ${String(params.code)}.`, 404),
    ),
    http.get("/api/users", () => ok([{ id: "m1", name: "Rahul Verma" }], { page: 1, limit: 1, total: 1 })),
    http.post("/api/issue-requests", async ({ request }) => {
      seen.issued.push(await request.json());
      return ok({ id: "R-0001", status: "approved", partName: "Brake pad set, front", message: "ok" });
    }),
    http.post("/api/issue-requests/:id/undo", ({ params }) => {
      seen.cancelled.push(String(params.id));
      return ok({ id: params.id, status: "cancelled", message: "ok" });
    }),
  );
  return seen;
}

const field = (): HTMLInputElement => screen.getByLabelText("Part code") as HTMLInputElement;
const qtyBox = (): HTMLInputElement => screen.getByRole("textbox", { name: "Quantity" }) as HTMLInputElement;

async function open(role: "store" | "admin" | "mechanic" = "store"): Promise<void> {
  signIn(role);
  renderApp("/scan");
  await screen.findByLabelText("Part code");
}
async function scan(code: string): Promise<void> {
  await userEvent.type(field(), `${code}{Enter}`);
}

beforeEach(() => localStorage.clear());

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

  it("should issue to the chosen mechanic, name the button after the result, then undo", async () => {
    const seen = serve();
    await open();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.getByRole("button", { name: "Issue 1" })).toBeDisabled();
    await userEvent.selectOptions(await screen.findByLabelText("Issue to"), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByRole("status")).toHaveTextContent("2 × Brake pad set, front issued to Rahul Verma");
    expect(seen.issued).toEqual([{ sku: "SP-0001", qty: 2, issuedTo: "Rahul Verma" }]);
    expect(field()).toHaveFocus();
    expect(screen.getByText("1 issued · 0 received this session")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(seen.cancelled).toEqual(["R-0001"]));
    expect(await screen.findByText("Nothing scanned yet today.")).toBeInTheDocument();
  });

  it("should confirm with Ctrl+Enter", async () => {
    const seen = serve();
    await open();
    await scan("SP-0001");
    await userEvent.selectOptions(await screen.findByLabelText("Issue to"), "Rahul Verma");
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

  it("should offer only Receive to an admin, with no Issue controls", async () => {
    serve();
    server.use(
      http.post("/api/parts/SP-0001/moves", () => ok({ id: "mv1", sku: "SP-0001", onHand: 34 })),
    );
    await open("admin");
    expect(screen.queryByRole("radiogroup", { name: "Mode" })).not.toBeInTheDocument();
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.queryByLabelText("Issue to")).not.toBeInTheDocument();
    fireEvent.change(qtyBox(), { target: { value: "24" } });
    await userEvent.click(screen.getByRole("button", { name: "Receive 24" }));
    expect(await screen.findByRole("status")).toHaveTextContent("24 × Brake pad set, front received");
  });

  it("should let a mechanic look a part up but not change stock", async () => {
    serve();
    await open("mechanic");
    await scan("SP-0001");
    await screen.findByRole("heading", { name: "Brake pad set, front" });
    expect(screen.getByText("Ask the store to issue this part.")).toBeInTheDocument();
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
    await userEvent.selectOptions(await screen.findByLabelText("Issue to"), "Rahul Verma");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await userEvent.click(screen.getByRole("button", { name: "Issue 2 to Rahul Verma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only 1 × Brake pad set, front available");
    expect(qtyBox()).toHaveValue("2");
    expect(screen.getByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
  });
});
