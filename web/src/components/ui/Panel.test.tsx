import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Panel } from "./Panel";

const rows = (n: number) => Array.from({ length: n }, (_, i) => <li key={i}>{`Row ${i + 1}`}</li>);
const show = (n: number): void => void render(<MemoryRouter><Panel title="Needs you" limit={3}>{rows(n)}</Panel></MemoryRouter>);

describe("Panel limit", () => {
  it("should show only the first rows, and open the rest in a window on click", async () => {
    show(7);
    const card = screen.getByRole("region", { name: "Needs you" });
    expect(within(card).getAllByText(/^Row \d$/)).toHaveLength(3);
    await userEvent.click(screen.getByRole("button", { name: "View all 7" }));
    const dialog = await screen.findByRole("dialog", { name: "Needs you" });
    expect(within(dialog).getAllByText(/^Row \d$/)).toHaveLength(7);
  });

  it("should not offer View all when everything fits", () => {
    show(3);
    expect(screen.queryByRole("button", { name: /View all/ })).not.toBeInTheDocument();
  });

  it("should close the window from the cross in its corner", async () => {
    show(7);
    await userEvent.click(screen.getByRole("button", { name: "View all 7" }));
    const dialog = await screen.findByRole("dialog", { name: "Needs you" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Close dialog" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
