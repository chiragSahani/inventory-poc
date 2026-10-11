import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { count, line, serveCount } from "../test/counts";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

// The camera itself can't run in a test: this stands in for one that has just read the label "SP-2".
vi.mock("../components/scan/CameraView", () => ({
  CameraView: ({ onCode }: { onCode: (c: string) => void }) => <button onClick={() => onCode("SP-2")}>Pretend to read a label</button>,
}));

afterEach(() => {
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

async function open(c = count(), role: "admin" | "manager" | "store" = "store"): Promise<ReturnType<typeof serveCount>> {
  const seen = serveCount(c);
  signIn(role);
  renderApp(`/stock-counts/${c.id}`);
  await screen.findByRole("heading", { level: 1, name: new RegExp(c.name) });
  return seen;
}

describe("counting", () => {
  it("should show the parts to count with no expected quantity anywhere", async () => {
    await open();
    const list = await screen.findByRole("list", { name: "Parts in this count" });
    expect(within(list).getAllByText("Not counted")).toHaveLength(3);
    expect(screen.queryByText(/system had/i)).not.toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "0 of 3 parts counted" })).toBeInTheDocument();
  });

  it("should count a part picked from the list, then reveal what the system had", async () => {
    const seen = await open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Brake pad set/ }));
    const qty = screen.getByRole("textbox", { name: "How many are there?" });
    await user.clear(qty);
    await user.type(qty, "8");
    await user.click(screen.getByRole("button", { name: "Save count" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Brake pad set: counted 8, the system had 10. Short by 2.");
    expect(seen.saved).toEqual([{ sku: "SP-1", counted: 8 }]);
  });

  it("should find a part by its scanned code, and a bin by its label", async () => {
    await open();
    const user = userEvent.setup();
    const scan = await screen.findByRole("textbox", { name: "Scan a bin label or a part code" });
    await user.type(scan, "sp-2{Enter}");
    expect(await screen.findByText("Oil filter", { selector: "p" })).toBeInTheDocument();
    await user.type(scan, "R2{Enter}");
    expect(await screen.findByText("Bin R2")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Parts in this count" });
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    expect(within(list).getByText("Fan belt")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all parts" }));
    expect(within(screen.getByRole("list", { name: "Parts in this count" })).getAllByRole("button")).toHaveLength(3);
    await user.type(scan, "NOPE-1{Enter}");
    expect(await screen.findByText("NOPE-1 isn't in this count.")).toBeInTheDocument();
  });

  it("should keep a count made offline, say it is waiting, and send it when the connection is back", async () => {
    const seen = await open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Brake pad set/ }));
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await user.click(screen.getByRole("button", { name: "Save count" }));
    expect((await screen.findAllByText("Waiting to sync")).length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem("count.waiting") ?? "[]")).toEqual([{ countId: "CNT-001", sku: "SP-1", counted: 0 }]);
    expect(seen.saved).toEqual([]);
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(seen.saved).toEqual([{ sku: "SP-1", counted: 0 }]));
    await waitFor(() => expect(localStorage.getItem("count.waiting")).toBe("[]"));
  });

  it("should show the server's reason when a count can't be saved", async () => {
    await open();
    server.use(http.put("/api/stock-counts/:id/lines/:sku", () => HttpResponse.json({ success: false, data: null, error: { code: "COUNT_STATE_CONFLICT", message: "This count is no longer open." }, meta: null }, { status: 409 })));
    await userEvent.click(await screen.findByRole("button", { name: /Brake pad set/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save count" }));
    expect(await screen.findByText("This count is no longer open.")).toBeInTheDocument();
  });

  it("should let a storekeeper finish counting but not approve, export or cancel", async () => {
    const seen = await open(count({ countedCount: 1, lines: [line("SP-1", "Brake pad set", { counted: 8, expected: 10, variance: -2, valueDelta: -100 }), line("SP-2", "Oil filter"), line("SP-3", "Fan belt")] }));
    for (const name of ["Approve changes", "Export CSV", "Cancel count"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Finish counting" }));
    await waitFor(() => expect(seen.actions).toEqual(["finish"]));
  });
});

describe("camera", () => {
  it("should offer the camera when there is one, and pick the part it reads", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: vi.fn(), enumerateDevices: () => Promise.resolve([{ kind: "videoinput" }]) },
      configurable: true,
    });
    await open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Scan with the camera" }));
    await user.click(screen.getByRole("button", { name: "Pretend to read a label" }));
    expect(await screen.findByText("Oil filter", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pretend to read a label" })).not.toBeInTheDocument();
  });

  it("should not offer the camera when the device has none", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    await open();
    await screen.findByRole("textbox", { name: "Scan a bin label or a part code" });
    expect(screen.queryByRole("button", { name: "Scan with the camera" })).not.toBeInTheDocument();
  });
});

describe("offline finish and approve", () => {
  const offline = (on: boolean): void => {
    Object.defineProperty(navigator, "onLine", { value: !on, configurable: true });
  };
  const reviewing = count({ status: "review", countedCount: 1, lines: [line("SP-1", "Brake pad set", { counted: 8, expected: 10, variance: -2, valueDelta: -100 }), line("SP-2", "Oil filter"), line("SP-3", "Fan belt")] });

  it("should keep an approval made offline, say so, and send it when the connection is back", async () => {
    const seen = await open(reviewing, "manager");
    const user = userEvent.setup();
    offline(true);
    await user.click(await screen.findByRole("button", { name: "Approve changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Update the stock from this count?" });
    expect(dialog).toHaveTextContent("You are offline");
    await user.click(within(dialog).getByRole("button", { name: "Update stock" }));
    expect(await screen.findByText(/Waiting to send: Approve/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve changes" })).not.toBeInTheDocument();
    expect(seen.actions).toEqual([]);
    offline(false);
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(seen.actions).toEqual(["approve"]));
    await waitFor(() => expect(localStorage.getItem("count.actions")).toBe("[]"));
  });

  it("should send counted lines before the finish that was made after them", async () => {
    const order: string[] = [];
    const seen = await open();
    server.events.on("request:start", ({ request }) => void order.push(`${request.method} ${new URL(request.url).pathname}`));
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Brake pad set/ }));
    offline(true);
    await user.click(screen.getByRole("button", { name: "Save count" }));
    await user.click(await screen.findByRole("button", { name: "Finish counting" }));
    expect(await screen.findByText(/Waiting to send: Finish/)).toBeInTheDocument();
    order.length = 0;
    offline(false);
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(seen.actions).toEqual(["finish"]));
    const sent = order.filter((o) => o.startsWith("PUT") || o.endsWith("/finish"));
    expect(sent).toEqual(["PUT /api/stock-counts/CNT-001/lines/SP-1", "POST /api/stock-counts/CNT-001/finish"]);
  });

  it("should tell the person when the server refuses what was waiting", async () => {
    await open(reviewing, "manager");
    server.use(http.post("/api/stock-counts/:id/approve", () => HttpResponse.json({ success: false, data: null, error: { code: "COUNT_STATE_CONFLICT", message: "Someone else already approved this count." }, meta: null }, { status: 409 })));
    const user = userEvent.setup();
    offline(true);
    await user.click(await screen.findByRole("button", { name: "Approve changes" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Update stock" }));
    await screen.findByText(/Waiting to send/);
    offline(false);
    fireEvent(window, new Event("online"));
    expect(await screen.findByText(/Someone else already approved this count/)).toBeInTheDocument();
    expect(localStorage.getItem("count.actions")).toBe("[]");
  });
});

describe("review and approval", () => {
  const reviewed = count({
    status: "review",
    countedCount: 2,
    lines: [line("SP-1", "Brake pad set", { counted: 8, expected: 10, variance: -2, valueDelta: -100 }), line("SP-2", "Oil filter", { counted: 4, expected: 4, variance: 0, valueDelta: 0 }), line("SP-3", "Fan belt")],
  });

  it("should show the differences in quantity and rupees, the accuracy, and what was left uncounted when the owner reviews", async () => {
    await open(reviewed, "admin");
    const table = await screen.findByRole("table", { name: "Counted parts" });
    const pad = within(table).getByRole("rowheader", { name: /Brake pad set/ }).closest("tr") as HTMLElement;
    expect(within(pad).getByText("Short 2")).toBeInTheDocument();
    expect(within(pad).getByText("-₹100")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("1 not counted, left as they are")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "How many are there?" })).not.toBeInTheDocument();
  });

  it("should confirm before changing the stock, then approve", async () => {
    const seen = await open(reviewed, "manager");
    await userEvent.click(await screen.findByRole("button", { name: "Approve changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Update the stock from this count?" });
    expect(dialog).toHaveTextContent("Stock count");
    await userEvent.click(within(dialog).getByRole("button", { name: "Update stock" }));
    await waitFor(() => expect(seen.actions).toEqual(["approve"]));
  });

  it("should send a review back to counting", async () => {
    const seen = await open(reviewed, "manager");
    await userEvent.click(await screen.findByRole("button", { name: "Back to counting" }));
    await waitFor(() => expect(seen.actions).toEqual(["reopen"]));
  });

  it("should say when the count can't be found", async () => {
    server.use(http.get("/api/stock-counts/:id", () => HttpResponse.json({ success: false, data: null, error: { code: "NOT_FOUND", message: "x" }, meta: null }, { status: 404 })));
    signIn("manager");
    renderApp("/stock-counts/CNT-404");
    expect(await screen.findByText("We can't find that stock count.")).toBeInTheDocument();
  });
});

describe("money in a count review", () => {
  it("should show no rupee tiles or Value column when a manager reviews a count", async () => {
    const reviewed = count({
      status: "review",
      countedCount: 2,
      lines: [line("SP-1", "Brake pad set", { counted: 8, expected: 10, variance: -2 }), line("SP-2", "Oil filter", { counted: 4, expected: 4, variance: 0 }), line("SP-3", "Fan belt")],
    });
    await open(reviewed, "manager");
    const table = await screen.findByRole("table", { name: "Counted parts" });
    expect(within(table).queryByRole("columnheader", { name: "Value" })).not.toBeInTheDocument();
    expect(screen.queryByText("Net difference")).not.toBeInTheDocument();
    expect(screen.getByText("Accuracy")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("₹");
    expect(document.body).not.toHaveTextContent(/NaN|undefined/);
  });
});
