import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ChartCard } from "./ChartCard";

const table = { columns: ["Category", "Issued"], rows: [["Brakes", "₹1,20,000"], ["Filters", "₹45,000"]] };

function card(loading = false): void {
  render(
    <ChartCard title="Consumption by category" summary="Brakes lead with ₹1,20,000." table={table} loading={loading}>
      <svg data-testid="plot" />
    </ChartCard>,
  );
}

describe("ChartCard", () => {
  it("should give screen readers a summary and the data table while showing the chart", () => {
    card();
    expect(screen.getByRole("group", { name: "Consumption by category. Brakes lead with ₹1,20,000." })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Brakes" })).toBeInTheDocument();
  });

  it("should switch to the table and back", async () => {
    card();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "View as table" }));
    expect(screen.queryByTestId("plot")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View as chart" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "View as chart" }));
    expect(screen.getByTestId("plot")).toBeInTheDocument();
  });

  it("should show a chart-shaped skeleton and no chart while loading", () => {
    card(true);
    expect(screen.queryByTestId("plot")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Consumption by category" }).closest("section")).toHaveAttribute("aria-busy", "true");
  });
});
