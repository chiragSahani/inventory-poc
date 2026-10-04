import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { serve } from "../test/scan";
import { listOf, part, serveList, signIn } from "../test/parts";
import { serveUsers } from "../test/users";
import { renderApp } from "../test/utils";

describe("route change focus", () => {
  it("should move focus to the new page's h1, set the tab title and announce the page", async () => {
    serveList(listOf([part()]));
    serveUsers();
    signIn("admin");
    renderApp("/parts");
    await screen.findByRole("heading", { level: 1, name: "Parts" });
    await userEvent.click(screen.getByRole("link", { name: "Users" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Users" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(document.title).toBe("Users · Accretion Industries");
    expect(screen.getByText("Users", { selector: "[aria-live='polite']" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Users" })).not.toHaveFocus();
  });

  it("should leave focus where the page put it when a text field took it, as on Scan", async () => {
    serve();
    serveList(listOf([part()]));
    serveUsers();
    signIn("admin");
    renderApp("/parts");
    await screen.findByRole("heading", { level: 1, name: "Parts" });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Scan" }));
    const field = await screen.findByLabelText("Part code");
    await new Promise((r) => setTimeout(r, 50));
    expect(field).toHaveFocus();
  });

  it("should not move focus when the page first loads", async () => {
    serveList(listOf([part()]));
    serveUsers();
    signIn("admin");
    renderApp("/parts");
    const heading = await screen.findByRole("heading", { level: 1, name: "Parts" });
    expect(heading).not.toHaveFocus();
  });
});
