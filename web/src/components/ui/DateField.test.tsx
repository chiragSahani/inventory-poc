import { useState, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateField, parseTyped } from "./DateField";

function Harness({ start = "" }: { start?: string }): ReactElement {
  const [value, setValue] = useState(start);
  return (
    <>
      <DateField label="Expected delivery date" value={value} onChange={setValue} />
      <output>{value || "none"}</output>
    </>
  );
}

describe("DateField", () => {
  it("should read a typed day-first date and an ISO date, and refuse a day that does not exist", () => {
    expect(parseTyped("02/11/2026")).toBe("2026-11-02");
    expect(parseTyped("2026-11-02")).toBe("2026-11-02");
    expect(parseTyped("31/02/2026")).toBeNull();
    expect(parseTyped("2/11")).toBeNull();
  });

  it("should pick a day from the calendar and show it day first", async () => {
    render(<Harness start="2026-11-02" />);
    expect(screen.getByLabelText("Expected delivery date")).toHaveValue("02/11/2026");
    await userEvent.click(screen.getByRole("button", { name: "Pick expected delivery date from a calendar" }));
    expect(screen.getByRole("gridcell", { name: /\s2 November 2026/ })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("2026-11-03");
  });

  it("should move to the last day of a shorter month", async () => {
    render(<Harness start="2026-01-31" />);
    await userEvent.click(screen.getByRole("button", { name: /from a calendar/ }));
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("gridcell", { name: /\s28 February 2026/ })).toHaveAttribute("tabindex", "0");
  });

  it("should clear the date", async () => {
    render(<Harness start="2026-11-02" />);
    await userEvent.click(screen.getByRole("button", { name: /from a calendar/ }));
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("status")).toHaveTextContent("none");
  });
});
