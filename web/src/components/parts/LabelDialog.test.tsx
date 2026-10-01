import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/server";
import { listOf, part, serveList, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";

const tab = { location: { href: "" }, close: vi.fn() };
let body: unknown;

beforeEach(() => {
  tab.location.href = "";
  body = undefined;
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  serveList(listOf([part(), part({ sku: "SP-0002", name: "Felt pad" })], 2));
  server.use(
    http.post("/api/labels", async ({ request }) => {
      body = await request.json();
      return new HttpResponse("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
    }),
  );
  signIn("store");
});
afterEach(() => vi.restoreAllMocks());

async function openDialog(): Promise<HTMLElement> {
  renderApp("/parts");
  await screen.findByText("Ball bearing 6205");
  await userEvent.click(screen.getByRole("button", { name: "Print labels" }));
  return screen.findByRole("dialog", { name: "Print labels" });
}

describe("print labels", () => {
  it("should post the unprinted filter and open the PDF when Not printed yet is chosen", async () => {
    const dialog = await openDialog();
    expect(await within(dialog).findByText("Not printed yet (2)")).toBeInTheDocument();
    expect(within(dialog).getByText(/paper size 50 x 25 mm, scale 100%/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Print labels" }));
    await waitFor(() => expect(tab.location.href).toBe("blob:test"));
    expect(body).toEqual({ filter: "unprinted", size: "thermal", markPrinted: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("should post the chosen skus when Selected parts is chosen", async () => {
    renderApp("/parts");
    await screen.findByText("Felt pad");
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Felt pad" }));
    await userEvent.click(screen.getByRole("button", { name: "Print labels (1)" }));
    const dialog = await screen.findByRole("dialog", { name: "Print labels" });
    expect(within(dialog).getByRole("radio", { name: "Selected parts (1)" })).toBeChecked();
    await userEvent.click(within(dialog).getByRole("button", { name: "Print labels" }));
    await waitFor(() => expect(body).toEqual({ skus: ["SP-0002"], size: "thermal", markPrinted: true }));
  });

  it("should post the all filter and the A4 size when those are chosen", async () => {
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("radio", { name: /All parts/ }));
    await userEvent.click(within(dialog).getByRole("radio", { name: "A4 sheet, 24 per page" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Print labels" }));
    await waitFor(() => expect(body).toEqual({ filter: "all", size: "a4", markPrinted: true }));
    expect(tab.location.href).toBe("blob:test");
  });

  it("should keep Selected parts disabled when nothing is selected", async () => {
    const dialog = await openDialog();
    expect(within(dialog).getByRole("radio", { name: /Selected parts/ })).toBeDisabled();
  });

  it("should show the server message and close the empty tab when printing fails", async () => {
    server.use(
      http.post("/api/labels", () =>
        HttpResponse.json({ error: "Could not make the labels." }, { status: 500 }),
      ),
    );
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Print labels" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not make the labels.");
    expect(tab.close).toHaveBeenCalled();
  });
});
