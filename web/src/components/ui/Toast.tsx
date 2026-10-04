import { useEffect, useRef, useState, type ReactElement } from "react";
import { Button } from "./Button";

const MIN_MS = 6000;

interface ToastProps {
  message: string;
  /** A second, quieter line under the message. */
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
  onClose: () => void;
  durationMs?: number;
}

// Stays at least 6 seconds; the countdown pauses while the pointer or focus is inside.
export function Toast({ message, detail, actionLabel, onAction, onClose, durationMs = MIN_MS }: ToastProps): ReactElement {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(Math.max(durationMs, MIN_MS));

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = setTimeout(onClose, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [paused, onClose]);

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="flex items-center gap-3 rounded-(--radius-xl) bg-(--bg-inverse) py-2 pr-2 pl-5 t-callout text-(--text-inverse) shadow-e2"
    >
      <span>
        {message}
        {detail ? <span className="block t-footnote opacity-80">{detail}</span> : null}
      </span>
      {actionLabel ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={onAction}
          className="text-(--text-inverse) hover:bg-(--text-secondary)"
        >
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
