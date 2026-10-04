import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/server";
import { listOf, part } from "../../test/parts";
import { ToastProvider } from "../Toast";
import { LabelDialog, labelsFor, type LabelSource } from "./LabelDialog";

function show(source: LabelSource, onClose = (): void => undefined): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <LabelDialog source={source} onClose={onClose} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const seal = part({ sku: "SP-0008", name: "Seal", rack: "R2" });
afterEach(() => vi.restoreAllMocks());

describe("labels for small and big parts", () => {
  it("should print one label for a small part and one for each piece on hand of a big part", () => {
    const bolts = part({ sku: "SP-1", name: "Bolt M8", tracking: "bulk", onHand: 500 });
    const gearbox = part({ sku: "SP-2", name: "Gearbox", tracking: "serial", onHand: 3 });
    const empty = part({ sku: "SP-3", name: "Motor", tracking: "serial", onHand: 0 });
    expect(labelsFor([bolts, gearbox, empty]).map((p) => p.sku)).toEqual(["SP-1", "SP-2", "SP-2", "SP-2", "SP-3"]);
  });

  it("should stop at 100 labels for one part, and say big parts get one per piece", async () => {
    vi.spyOn(window, "print").mockImplementation(() => undefined);
    expect(labelsFor([part({ sku: "SP-9", tracking: "serial", onHand: 5000 })])).toHaveLength(100);
    show({ kind: "parts", parts: [part({ sku: "SP-2", name: "Gearbox", tracking: "serial", onHand: 2 })] });
    expect(await screen.findByRole("dialog", { name: "Printing labels" })).toHaveTextContent("Big parts get one label for each piece on hand.");
    expect(document.querySelectorAll(".label-sheet .label")).toHaveLength(2);
  });
});

describe("label dialog", () => {
  it("should build one 50 x 25 mm label per part with a QR code and the name, hidden from screen readers", async () => {
    vi.spyOn(window, "print").mockImplementation(() => undefined);
    show({ kind: "parts", parts: [seal, part({ sku: "SP-0009", name: "Pin", rack: null })] });
    expect(await screen.findByRole("dialog", { name: "Printing labels" })).toHaveTextContent("paper size 50 × 25 mm, scale 100%");
    const sheet = document.querySelector(".label-sheet") as HTMLElement;
    expect(sheet).toHaveAttribute("aria-hidden", "true");
    const labels = sheet.querySelectorAll(".label");
    expect(labels).toHaveLength(2);
    expect(labels[0]).toHaveTextContent("Seal");
    expect(labels[0]?.querySelector("svg")).not.toBeNull();
    expect(labels[0]?.className).toContain("w-[50mm]");
    expect(labels[0]?.className).toContain("h-[25mm]");
  });

  it("should wait for the print window to close before asking, and mark nothing until Yes", async () => {
    vi.spyOn(window, "print").mockImplementation(() => undefined);
    let marked = 0;
    server.use(http.post("/api/labels/printed", () => ((marked += 1), HttpResponse.json({ success: true, data: { marked: 1 }, error: null, meta: null }))));
    show({ kind: "parts", parts: [seal] });
    await screen.findByRole("dialog", { name: "Printing labels" });
    expect(screen.queryByRole("button", { name: "Yes, mark as printed" })).not.toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event("afterprint")));
    expect(await screen.findByRole("dialog", { name: "Did the labels print correctly?" })).toHaveTextContent("1 label sent to the printer");
    expect(marked).toBe(0);
  });

  it("should keep asking, with the server's words, when marking fails", async () => {
    vi.spyOn(window, "print").mockImplementation(() => void window.dispatchEvent(new Event("afterprint")));
    server.use(http.post("/api/labels/printed", () => HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 })));
    const onClose = vi.fn();
    show({ kind: "parts", parts: [seal] }, onClose);
    const dialog = await screen.findByRole("dialog", { name: "Did the labels print correctly?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Yes, mark as printed" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Yes, mark as printed" })).toBeEnabled();
  });

  it("should say so when every label is already printed", async () => {
    server.use(http.get("/api/parts", () => HttpResponse.json(listOf([], 0))));
    const onClose = vi.fn();
    show({ kind: "unprinted" }, onClose);
    const dialog = await screen.findByRole("dialog", { name: "No labels to print" });
    expect(dialog).toHaveTextContent("Every label has been printed already.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("should say it could not get the labels when the list fails", async () => {
    server.use(http.get("/api/parts", () => HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 })));
    show({ kind: "unprinted" });
    const dialog = await screen.findByRole("dialog", { name: "Couldn't get the labels" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Close" })).toBeInTheDocument());
  });

  it("should mark in batches of 500 when there are more labels than that", async () => {
    vi.spyOn(window, "print").mockImplementation(() => void window.dispatchEvent(new Event("afterprint")));
    const sizes: number[] = [];
    server.use(
      http.post("/api/labels/printed", async ({ request }) => {
        sizes.push(((await request.json()) as { partIds: string[] }).partIds.length);
        return HttpResponse.json({ success: true, data: { marked: 0 }, error: null, meta: null });
      }),
    );
    show({ kind: "parts", parts: Array.from({ length: 501 }, (_, i) => part({ sku: `SP-${i}`, name: `Part ${i}` })) });
    // 501 barcodes take a moment to draw.
    await userEvent.click(await screen.findByRole("button", { name: "Yes, mark as printed" }, { timeout: 30_000 }));
    await waitFor(() => expect(sizes).toEqual([500, 1]));
  }, 60_000);
});
