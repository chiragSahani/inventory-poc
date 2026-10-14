import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { count, serveCount, serveList } from "../test/counts";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

const ok = (data: unknown): Response => HttpResponse.json({ success: true, data, error: null, meta: null });
const due = [{ abc: "A" as const, cadenceDays: 30, lastCountAt: "2026-08-01T00:00:00.000Z", due: true }, { abc: "B" as const, cadenceDays: 90, lastCountAt: null, due: false }];

async function open(role: "admin" | "manager" | "store" = "admin"): Promise<void> {
  signIn(role);
  renderApp("/stock-counts");
  await screen.findByRole("heading", { level: 1, name: "Stock count" });
}

describe("stock counts list", () => {
  it("should list counts with status in words, progress and accuracy", async () => {
    serveList([count(), count({ id: "CNT-002", name: "Class A parts", status: "approved", countedCount: 20, lineCount: 20, accuracyPct: 95 })]);
    await open();
    const table = await screen.findByRole("table", { name: "Stock counts" });
    expect(within(table).getByText("Counting")).toBeInTheDocument();
    expect(within(table).getByText("Approved")).toBeInTheDocument();
    expect(within(table).getByText("20 of 20")).toBeInTheDocument();
    expect(within(table).getByText("95%")).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "Class A parts" })).toHaveAttribute("href", "/stock-counts/CNT-002");
  });

  it("should say which ABC class is due and start a count for it", async () => {
    serveList([count()], due);
    let sent: unknown = null;
    server.use(http.post("/api/stock-counts", async ({ request }) => ((sent = await request.json()), ok(count({ id: "CNT-009" })))), http.get("/api/stock-counts/CNT-009", () => ok(count({ id: "CNT-009" }))));
    await open();
    const prompts = await screen.findByRole("region", { name: "Counts that are due" });
    expect(prompts).toHaveTextContent("Class A parts are due for a count.");
    expect(prompts).toHaveTextContent("every month");
    expect(within(prompts).queryByText(/Class B/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Count class A parts" }));
    const dialog = await screen.findByRole("dialog", { name: "New stock count" });
    expect(within(dialog).getByRole("combobox", { name: "What do you want to count?" })).toHaveValue("abc");
    await userEvent.click(within(dialog).getByRole("button", { name: "Start count" }));
    await waitFor(() => expect(sent).toEqual({ scope: { type: "abc", value: "A" } }));
  });

  it("should make a count of a rack, asking which one", async () => {
    serveList([]);
    let sent: unknown = null;
    server.use(http.post("/api/stock-counts", async ({ request }) => ((sent = await request.json()), ok(count({ id: "CNT-009" })))), http.get("/api/stock-counts/CNT-009", () => ok(count({ id: "CNT-009" }))));
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "New count" }));
    const dialog = await screen.findByRole("dialog", { name: "New stock count" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Start count" }));
    expect(await within(dialog).findByText("Say which one to count.")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Rack or bin" }), "R1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Start count" }));
    await waitFor(() => expect(sent).toEqual({ scope: { type: "location", value: "R1" } }));
    serveCount(count({ id: "CNT-009" }));
  });

  it("should offer a random 20 with no question to answer", async () => {
    serveList([]);
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "New count" }));
    const dialog = await screen.findByRole("dialog", { name: "New stock count" });
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "What do you want to count?" }), "random");
    expect(within(dialog).getByText(/Twenty parts are picked at random/)).toBeInTheDocument();
  });

  it.each(["manager", "store"] as const)("should not be open to a %s", async (role) => {
    serveList([]);
    signIn(role);
    renderApp("/stock-counts");
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Stock count" })).not.toBeInTheDocument());
    expect(screen.queryByRole("link", { name: "Stock count" })).not.toBeInTheDocument();
  });

  it("should start a count made offline once the connection is back", async () => {
    serveList([count()]);
    let sent: unknown = null;
    server.use(http.post("/api/stock-counts", async ({ request }) => ((sent = await request.json()), ok(count({ id: "CNT-010" })))));
    await open();
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await userEvent.click(await screen.findByRole("button", { name: "New count" }));
    const dialog = await screen.findByRole("dialog", { name: "New stock count" });
    await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "What do you want to count?" }), "random");
    await userEvent.click(within(dialog).getByRole("button", { name: "Start count" }));
    expect(await screen.findByText(/1 count is waiting to start: Random 20 parts/)).toBeInTheDocument();
    expect(sent).toBeNull();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(sent).toEqual({ scope: { type: "random" } }));
    await waitFor(() => expect(screen.queryByText(/waiting to start/)).not.toBeInTheDocument());
    localStorage.clear();
  });
});
