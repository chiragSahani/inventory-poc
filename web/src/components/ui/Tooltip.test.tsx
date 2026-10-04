import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "./Tooltip";

afterEach(() => vi.useRealTimers());

describe("Tooltip", () => {
  it("should show after 300ms of hover, stay while the pointer is on it, and go when it leaves", () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Requests · 6 waiting">
        <button type="button">Requests</button>
      </Tooltip>,
    );
    const trigger = screen.getByRole("button");
    fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    act(() => void vi.advanceTimersByTime(299));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2));
    const tip = screen.getByRole("tooltip");

    fireEvent.pointerLeave(trigger);
    fireEvent.pointerEnter(tip);
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.pointerLeave(tip);
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("should show at once on focus, never on touch, and never when disabled", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <Tooltip label="Tip">
        <button type="button">A</button>
      </Tooltip>,
    );
    fireEvent.pointerEnter(screen.getByRole("button"), { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.focus(screen.getByRole("button"));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    rerender(
      <Tooltip label="Tip" enabled={false}>
        <button type="button">A</button>
      </Tooltip>,
    );
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
