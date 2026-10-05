import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface TooltipProps {
  label: string;
  /** When false the tooltip never shows, e.g. a label that is already visible. */
  enabled?: boolean;
  className?: string;
  /** Beside the trigger by default; "below" sits under it with its right edge on the trigger's, for the last card in a row. */
  side?: "right" | "below";
  children: ReactNode;
}

const SHOW_AFTER_MS = 300;
const LEAVE_MS = 120;

// To the right of its trigger. Hover shows it after 300ms, keyboard focus at once; Escape closes it,
// and it stays open while the pointer is on it (WCAG 1.4.13).
export function Tooltip({ label, enabled = true, className = "", side = "right", children }: TooltipProps): ReactElement {
  const trigger = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null);

  const clear = (): void => window.clearTimeout(timer.current);
  const show = (): void => {
    clear();
    const box = trigger.current?.getBoundingClientRect();
    if (!box) return;
    setSpot(side === "below" ? { top: box.bottom + 8, left: box.right } : { top: box.top + box.height / 2, left: box.right + 8 });
  };
  const hide = (): void => {
    clear();
    setSpot(null);
  };
  const hideSoon = (): void => {
    clear();
    timer.current = window.setTimeout(hide, LEAVE_MS);
  };

  const visible = spot !== null && enabled;
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setSpot(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [visible]);
  useEffect(() => clear, []);

  return (
    <div
      ref={trigger}
      className={className}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch") return;
        clear();
        timer.current = window.setTimeout(show, SHOW_AFTER_MS);
      }}
      onPointerLeave={hideSoon}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {visible
        ? createPortal(
            <div
              role="tooltip"
              onPointerEnter={clear}
              onPointerLeave={hideSoon}
              style={{ top: spot.top, left: spot.left }}
              className={`fixed z-[60] rounded-(--radius-lg) bg-(--bg-inverse) px-3 py-1.5 t-small-medium text-(--text-inverse) shadow-e2 ${side === "below" ? "w-max max-w-64 -translate-x-full" : "-translate-y-1/2 whitespace-nowrap"}`}
            >
              {label}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
