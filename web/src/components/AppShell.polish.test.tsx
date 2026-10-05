import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { server } from "../test/server";
import { serveReports, valuation } from "../test/reports";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

afterEach(() => {
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  server.resetHandlers();
});

describe("polish", () => {
  it("should say the page isn't found rather than quietly going home", async () => {
    serveReports(valuation);
    signIn("manager");
    renderApp("/no/such/page");
    expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go to home" })).toBeInTheDocument();
  });

  it("should show a banner while offline and drop it when the connection is back", async () => {
    serveReports(valuation);
    signIn("manager");
    renderApp("/reports");
    await screen.findByRole("heading", { level: 1, name: "Reports" });
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument();
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(await screen.findByText(/You are offline/)).toBeInTheDocument();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument();
  });
});
