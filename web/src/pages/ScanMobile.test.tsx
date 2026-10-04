import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { server } from "../test/server";
import { ok, serve } from "../test/scan";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

const desktopMatchMedia = window.matchMedia;

function phone(): void {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
  phone();
});
afterEach(() => {
  window.matchMedia = desktopMatchMedia;
});

async function open(role: "store" | "admin" = "store"): Promise<void> {
  signIn(role);
  renderApp("/scan");
  await screen.findByRole("heading", { level: 1, name: "Scan" });
}

async function typeCode(code: string): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: "Type a code instead" }));
  const dialog = await screen.findByRole("dialog", { name: "Type a code" });
  await userEvent.type(within(dialog).getByLabelText("Part code"), code);
  await userEvent.click(within(dialog).getByRole("button", { name: "Look up" }));
}

describe("scan on a phone", () => {
  it("should show the Scan top bar with Type a code instead, and no logo bar or desktop cards", async () => {
    serve();
    await open();
    expect(screen.getByRole("button", { name: "Type a code instead" })).toBeInTheDocument();
    // Only the (CSS-hidden) sidebar logo: the shell's phone logo bar is left out on this screen.
    expect(screen.getAllByAltText("Accretion Industries")).toHaveLength(1);
    expect(screen.queryByLabelText("Part code")).not.toBeInTheDocument();
    expect(screen.queryByText("Ready to scan")).not.toBeInTheDocument();
  });

  it("should say so when the device has no camera", async () => {
    serve();
    await open();
    expect(await screen.findByText("No camera found")).toBeInTheDocument();
  });

  it("should open a result sheet with the mode control, stock and a large stepper after a typed code", async () => {
    serve();
    await open();
    await typeCode("sp-0001");
    const sheet = await screen.findByRole("region", { name: "Scan result" });
    expect(within(sheet).getByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
    expect(within(sheet).getByRole("radiogroup", { name: "Mode" })).toBeInTheDocument();
    expect(within(sheet).getByText("In stock")).toBeInTheDocument();
    expect(within(sheet).getByText("10")).toBeInTheDocument();
    expect(within(sheet).getByRole("textbox", { name: "Quantity" })).toHaveValue("1");
  });

  it("should issue from the sheet and show the toast at the top with Undo", async () => {
    const seen = serve();
    await open();
    await typeCode("SP-0001");
    const sheet = await screen.findByRole("region", { name: "Scan result" });
    await userEvent.selectOptions(await within(sheet).findByLabelText("Issue to"), "Rahul Verma");
    await userEvent.click(within(sheet).getByRole("button", { name: "Issue 1 to Rahul Verma" }));
    expect(await screen.findByRole("status")).toHaveTextContent("1 × Brake pad set, front issued to Rahul Verma");
    expect(seen.issued).toHaveLength(1);
    expect(screen.getByText(/1 issued/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(seen.cancelled).toEqual(["R-0001"]));
    expect(screen.queryByText(/1 issued/)).not.toBeInTheDocument();
  });

  it("should close the sheet with Close and go back to the camera", async () => {
    serve();
    await open();
    await typeCode("SP-0001");
    await screen.findByRole("region", { name: "Scan result" });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Scan result" })).not.toBeInTheDocument();
  });

  it("should show the unknown-code warning with Try again inside the sheet", async () => {
    serve();
    await open();
    await typeCode("acc-xx-0001");
    const sheet = await screen.findByRole("region", { name: "Scan result" });
    expect(within(sheet).getByRole("alert")).toHaveTextContent("No part has the code ACC-XX-0001.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Try again" }));
    expect(screen.queryByRole("region", { name: "Scan result" })).not.toBeInTheDocument();
  });

  it("should show a count on the Requests tab when requests are waiting", async () => {
    serve();
    server.use(
      http.get("/api/dashboard/summary", () =>
        ok({ pendingRequests: 3, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 1, categories: 1, labelsToPrint: 0, newPartsForLabels: 0 }),
      ),
    );
    await open("admin");
    const tabs = screen.getByRole("navigation", { name: "Tabs" });
    expect(await within(tabs).findByText("3 waiting")).toBeInTheDocument();
    expect(within(tabs).getByRole("link", { name: /Scan/ })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("button", { name: "Account" })).toBeInTheDocument();
  });

  it("should still take a scanner burst on a tablet with a keyboard", async () => {
    serve();
    await open();
    document.body.focus();
    for (const key of ["S", "P", "-", "0", "0", "0", "1", "Enter"]) fireEvent.keyDown(document.body, { key });
    expect(await screen.findByRole("heading", { name: "Brake pad set, front" })).toBeInTheDocument();
  });
});
