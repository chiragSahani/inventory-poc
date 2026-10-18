import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { EmptyState } from "./EmptyState";
import { Meter } from "./Meter";
import { RequestRow } from "./RequestRow";
import { SegmentedControl } from "./SegmentedControl";
import { StatCard } from "./StatCard";
import { Stepper, clampQty } from "./Stepper";
import { StockBadge, stockLevel } from "./StockBadge";
import { Toast } from "./Toast";

afterEach(() => vi.useRealTimers());

describe("StatCard", () => {
  it("should format the value in Indian grouping and link the whole card when href is set", () => {
    render(
      <MemoryRouter>
        <StatCard label="Parts in the list" value={124800} hint="Across 12 categories" href="/parts" />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: /Parts in the list/ });
    expect(link).toHaveAttribute("href", "/parts");
    expect(link).toHaveTextContent("1,24,800");
    expect(link).toHaveTextContent("Across 12 categories");
  });

  it("should render a plain card when there is no href", () => {
    render(<StatCard label="Low stock" value={3} hint="1 is out of stock" tone="warning" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("1 is out of stock")).toBeInTheDocument();
  });
});

describe("RequestRow", () => {
  const props = { partName: "Brake pad set, front", mechanic: "Rahul Verma", when: "25 min ago", qty: 2 };

  it("should call onApprove and onDecline from buttons with full accessible names", async () => {
    const onApprove = vi.fn();
    const onDecline = vi.fn();
    render(<ul><RequestRow {...props} onApprove={onApprove} onDecline={onDecline} /></ul>);
    await userEvent.click(screen.getByRole("button", { name: "Approve Brake pad set, front for Rahul Verma" }));
    await userEvent.click(screen.getByRole("button", { name: "Decline Brake pad set, front for Rahul Verma" }));
    expect(onApprove).toHaveBeenCalledOnce();
    expect(onDecline).toHaveBeenCalledOnce();
  });

  it("should show a badge instead of buttons when the request is approved or declined", () => {
    const { rerender } = render(<ul><RequestRow {...props} status="approved" onApprove={vi.fn()} onDecline={vi.fn()} /></ul>);
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(<ul><RequestRow {...props} status="declined" onApprove={vi.fn()} onDecline={vi.fn()} /></ul>);
    expect(screen.getByText("Declined")).toBeInTheDocument();
  });
});

describe("Toast", () => {
  it("should run Undo when pressed", async () => {
    const onAction = vi.fn();
    render(<Toast message="Approved" actionLabel="Undo" onAction={onAction} onClose={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Approved");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onAction).toHaveBeenCalledOnce();
  });

  it("should stay for at least 6 seconds and pause while hovered", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<Toast message="Approved" durationMs={1000} onClose={onClose} />);
    const toast = screen.getByRole("status");
    act(() => vi.advanceTimersByTime(5000));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(60_000));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(1100));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("StockBadge", () => {
  it.each([
    [0, 5, "out", "Out of stock"],
    [0, 0, "out", "Out of stock"],
    [3, 5, "low", "Low"],
    [5, 5, "low", "Low"],
    [6, 5, "ok", "In stock"],
  ])("should show level for onHand %i and reorder at %i", (onHand, reorderAt, level, text) => {
    expect(stockLevel(onHand, reorderAt)).toBe(level);
    render(<StockBadge onHand={onHand} reorderAt={reorderAt} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("Meter", () => {
  it("should expose its value to assistive tech", () => {
    render(<Meter value={3} max={10} label="Stock" />);
    const meter = screen.getByRole("meter", { name: "Stock" });
    expect(meter).toHaveAttribute("aria-valuenow", "3");
    expect(meter).toHaveAttribute("aria-valuemax", "10");
  });
});

describe("EmptyState", () => {
  it("should show the title, sentence and both actions", () => {
    render(
      <EmptyState
        icon="parts"
        title="Your parts list is empty"
        text="Add a part to get started."
        primary={<Button>Add your first part</Button>}
        secondary={<Button variant="secondary">Import from an invoice</Button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Your parts list is empty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add your first part" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import from an invoice" })).toBeInTheDocument();
  });
});

describe("Button", () => {
  it("should be busy and disabled while loading", () => {
    render(<Button loading>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
  });
});

describe("Dialog", () => {
  it("should be a labelled modal dialog", () => {
    render(<Dialog open onClose={vi.fn()} title="Decline this request?">body</Dialog>);
    const dialog = screen.getByRole("dialog", { name: "Decline this request?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("open");
  });

  it("should call onClose when the scrim is clicked", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Decline this request?">body</Dialog>);
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Stepper", () => {
  it("should stop at the maximum and show the hint", () => {
    const onChange = vi.fn();
    render(<Stepper label="Quantity" value={3} max={3} maxHint="Only 3 on hand." onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
    expect(screen.getByText("Only 3 on hand.")).toBeInTheDocument();
  });

  it("should let the field be emptied to type a new number, and put back the minimum when left empty", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Stepper label="Quantity" value={1} onChange={onChange} />);
    const field = screen.getByRole("textbox", { name: "Quantity" });
    await userEvent.clear(field);
    expect(field).toHaveValue("");
    expect(onChange).toHaveBeenLastCalledWith(0);
    await userEvent.type(field, "7");
    expect(onChange).toHaveBeenLastCalledWith(7);
    rerender(<Stepper label="Quantity" value={0} onChange={onChange} />);
    await userEvent.clear(field);
    await userEvent.tab();
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it("should clamp typed values between the minimum and maximum", () => {
    expect(clampQty(0, 1, 5)).toBe(1);
    expect(clampQty(99, 1, 5)).toBe(5);
    expect(clampQty(Number.NaN, 1, 5)).toBe(1);
    expect(clampQty(2.7, 1, 5)).toBe(2);
  });
});

describe("SegmentedControl", () => {
  it("should check the selected option and move with the arrow keys", async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Mode" value="issue" onChange={onChange} options={[{ value: "issue", label: "Issue" }, { value: "receive", label: "Receive" }]} />);
    expect(screen.getByRole("radio", { name: "Issue" })).toBeChecked();
    screen.getByRole("radio", { name: "Issue" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("receive");
  });
});
