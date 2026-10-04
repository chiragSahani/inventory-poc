import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { signIn } from "../test/parts";
import { ok } from "../test/scan";
import { renderApp } from "../test/utils";
import type { Reorder } from "../lib/reorders";

const reorder = (id: string, overrides: Partial<Reorder> = {}): Reorder => ({
  id,
  sku: "SP-0001",
  partName: "Brake pad set, front",
  qty: 12,
  status: "open",
  requestedBy: "u1",
  requestedByName: "Sam Store",
  onHand: 1,
  reorderAt: 5,
  createdAt: new Date(Date.now() - 25 * 60_000).toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

function serve(open: Reorder[], ordered: Reorder[] = []): { patches: unknown[] } {
  const seen = { patches: [] as unknown[] };
  server.use(
    http.get("/api/dashboard/summary", () =>
      ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }),
    ),
    http.get("/api/reorders", ({ request }) => {
      const status = new URL(request.url).searchParams.get("status");
      const items = status === "ordered" ? ordered : open;
      return ok(items, { page: 1, limit: items.length, total: items.length });
    }),
    http.patch("/api/reorders/:id", async ({ params, request }) => {
      seen.patches.push({ id: params.id, ...((await request.json()) as object) });
      return ok(reorder(String(params.id), { status: "ordered" }));
    }),
  );
  return seen;
}

const writeText = vi.fn<(text: string) => Promise<void>>();
beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(() => localStorage.clear());

async function open(role: "admin" | "manager" | "store" | "mechanic" = "admin"): Promise<void> {
  signIn(role);
  renderApp("/low-stock");
}

describe("low stock page", () => {
  it("should list what the store asked to order, with quantity, who asked and the note", async () => {
    serve([reorder("r1", { note: "Customer waiting" }), reorder("r2", { sku: "SP-0002", partName: "Oil filter", qty: 6 })]);
    await open("store");
    expect(await screen.findByRole("heading", { level: 1, name: "Low stock" })).toBeInTheDocument();
    const panel = await screen.findByRole("region", { name: "To order" });
    expect(within(panel).getByText("Brake pad set, front")).toBeInTheDocument();
    expect(within(panel).getAllByText(/asked by Sam Store · 25 min ago/)).toHaveLength(2);
    expect(within(panel).getByText("Customer waiting")).toBeInTheDocument();
    expect(within(panel).getByText("order 12")).toBeInTheDocument();
  });

  it("should say nothing needs ordering when the list is empty, and disable Copy list", async () => {
    serve([]);
    await open();
    expect(await screen.findByText("Nothing to order right now.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy list" })).toBeDisabled();
  });

  it("should copy the list as plain text for WhatsApp", async () => {
    serve([reorder("r1", { note: "Customer waiting" }), reorder("r2", { sku: "SP-0002", partName: "Oil filter", qty: 1248 })]);
    await open("store");
    await screen.findByText("Oil filter");
    await userEvent.click(screen.getByRole("button", { name: "Copy list" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText).toHaveBeenCalledWith(
      "To order (2):\n- 12 × Brake pad set, front (SP-0001), Customer waiting\n- 1,248 × Oil filter (SP-0002)",
    );
    expect(await screen.findByRole("status")).toHaveTextContent("List copied");
  });

  it("should say when the list could not be copied", async () => {
    serve([reorder("r1")]);
    writeText.mockRejectedValue(new Error("denied"));
    await open();
    await screen.findByText("Brake pad set, front");
    await userEvent.click(screen.getByRole("button", { name: "Copy list" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Couldn't copy the list");
  });

  it("should let admin and manager mark a request ordered or dismiss it", async () => {
    const seen = serve([reorder("r1")]);
    await open("manager");
    await userEvent.click(await screen.findByRole("button", { name: "Mark Brake pad set, front as ordered" }));
    await waitFor(() => expect(seen.patches).toEqual([{ id: "r1", status: "ordered" }]));
    await userEvent.click(screen.getByRole("button", { name: "Dismiss Brake pad set, front" }));
    await waitFor(() => expect(seen.patches).toHaveLength(2));
    expect(seen.patches[1]).toEqual({ id: "r1", status: "dismissed" });
  });

  it("should not show the store any buttons to order or dismiss", async () => {
    serve([reorder("r1")]);
    await open("store");
    await screen.findByText("Brake pad set, front");
    expect(screen.queryByRole("button", { name: /^Mark|^Dismiss/ })).not.toBeInTheDocument();
  });

  it("should show an On order list when something has been ordered", async () => {
    serve([reorder("r1")], [reorder("r9", { partName: "Fan belt", status: "ordered" })]);
    await open();
    const panel = await screen.findByRole("region", { name: "On order" });
    expect(within(panel).getByText("Fan belt")).toBeInTheDocument();
    expect(within(panel).getByText("Ordered")).toBeInTheDocument();
  });

  it("should show an error with Retry when the list fails to load", async () => {
    serve([]);
    server.use(http.get("/api/reorders", () => failure("Can't load the list.")));
    await open();
    expect(await screen.findByText("Can't load the list.")).toBeInTheDocument();
  });

  it("should send a mechanic to the scanner", async () => {
    serve([]);
    await open("mechanic");
    expect(await screen.findByRole("heading", { name: "Scan" })).toBeInTheDocument();
  });
});
