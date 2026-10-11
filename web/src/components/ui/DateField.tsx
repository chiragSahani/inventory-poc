import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { TextField } from "./TextField";
import { TOP_LAYER } from "./topLayer";

interface DateFieldProps {
  label: string;
  /** "YYYY-MM-DD", or "" for no date. */
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
}

// All date maths is on local calendar days: new Date("2026-11-02") is UTC midnight, the day before in some zones.
const pad = (n: number): string => String(n).padStart(2, "0");
const isoOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (iso: string): Date => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
};
const shown = (iso: string): string => (iso ? iso.split("-").reverse().join("/") : "");
const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" });
const dayName = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

// Typed as 02/11/2026 (day first) or 2026-11-02. Null until it is a real date.
export function parseTyped(text: string): string | null {
  const t = text.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t) ?? /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (!m) return null;
  const n = m.slice(1).map(Number);
  const [y = 0, mo = 0, d = 0] = String(m[1]).length === 4 ? n : [n[2], n[1], n[0]];
  const date = new Date(y, mo - 1, d);
  return date.getDate() === d && date.getMonth() === mo - 1 ? isoOf(date) : null;
}

function Calendar({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (iso: string) => void;
  onClose: () => void;
}): ReactElement {
  const today = isoOf(new Date());
  const [focus, setFocus] = useState(value || today);
  const grid = useRef<HTMLDivElement>(null);
  const at = dateOf(focus);
  const first = new Date(at.getFullYear(), at.getMonth(), 1);
  const days = Array.from(
    { length: 42 },
    (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i),
  );
  // A month move keeps the day, or the month's last day: 31 Jan goes to 28 Feb, not 3 Mar.
  const shift = (n: number, months = 0): void => {
    const last = new Date(at.getFullYear(), at.getMonth() + months + 1, 0).getDate();
    setFocus(isoOf(new Date(at.getFullYear(), at.getMonth() + months, Math.min(at.getDate(), last) + n)));
  };

  useEffect(() => {
    grid.current?.querySelector<HTMLElement>(`[data-day="${focus}"]`)?.focus();
  }, [focus]);

  const keys = (e: KeyboardEvent): void => {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => shift(-1),
      ArrowRight: () => shift(1),
      ArrowUp: () => shift(-7),
      ArrowDown: () => shift(7),
      PageUp: () => shift(0, -1),
      PageDown: () => shift(0, 1),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    move();
  };

  return (
    <div onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), onClose())}>
      <div className="flex items-center justify-between gap-2">
        <p aria-live="polite" className="m-0 pl-2 t-body-medium text-(--text-primary)">
          {monthName.format(first)}
        </p>
        <div className="flex">
          <IconButton
            label="Previous month"
            icon="chevronLeft"
            onClick={() => shift(0, -1)}
            className="size-(--control-sm)"
          />
          <IconButton
            label="Next month"
            icon="chevronRight"
            onClick={() => shift(0, 1)}
            className="size-(--control-sm)"
          />
        </div>
      </div>
      <div
        ref={grid}
        role="grid"
        aria-label={monthName.format(first)}
        onKeyDown={keys}
        className="mt-2 grid grid-cols-7 gap-0.5"
      >
        <div role="row" aria-hidden="true" className="contents">
          {WEEKDAYS.map((w, i) => (
            <span key={i} className="grid h-8 place-items-center t-caption text-(--text-secondary)">
              {w}
            </span>
          ))}
        </div>
        {[0, 1, 2, 3, 4, 5].map((week) => (
          <div key={week} role="row" className="contents">
            {days.slice(week * 7, week * 7 + 7).map((d) => {
              const iso = isoOf(d);
              const picked = iso === value;
              const outside = d.getMonth() !== first.getMonth();
              return (
                <button
                  key={iso}
                  type="button"
                  role="gridcell"
                  data-day={iso}
                  tabIndex={iso === focus ? 0 : -1}
                  aria-label={dayName.format(d)}
                  aria-selected={picked}
                  aria-current={iso === today ? "date" : undefined}
                  onClick={() => onPick(iso)}
                  className={`grid size-9 cursor-pointer place-items-center rounded-(--radius-pill) border-0 font-[inherit] t-body tabular outline-none focus-visible:shadow-[0_0_0_2px_var(--focus-ring)] ${picked ? "bg-(--action-primary) font-semibold text-(--text-inverse)" : `bg-transparent hover:bg-(--bg-hover) ${outside ? "text-(--text-tertiary)" : "text-(--text-primary)"}`} ${iso === today && !picked ? "font-semibold text-(--text-brand) ring-1 ring-(--border-strong) ring-inset" : ""}`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between border-t border-(--border-subtle) pt-2">
        <Button variant="tertiary" size="sm" onClick={() => onPick("")}>
          Clear
        </Button>
        <Button variant="tertiary" size="sm" onClick={() => onPick(today)}>
          Today
        </Button>
      </div>
    </div>
  );
}

// A date box in the app's own look: type the date, or pick it from the calendar. The calendar is a popover in
// the top layer, so it shows above an open dialog too.
export function DateField({ label, value, onChange, hint, error }: DateFieldProps): ReactElement {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const open = spot !== null;

  const close = (refocus: boolean): void => {
    setSpot(null);
    if (refocus) box.current?.querySelector("input")?.focus();
  };
  const toggle = (): void => {
    const r = box.current?.querySelector("input")?.getBoundingClientRect();
    if (open || !r) return close(false);
    const below = window.innerHeight - r.bottom > 360;
    setSpot({
      top: below ? r.bottom + 4 : Math.max(8, r.top - 356),
      left: Math.min(r.left, window.innerWidth - 312),
    });
  };

  useEffect(() => {
    if (!open) return;
    pop.current?.showPopover?.();
    const away = (e: Event): void => {
      if (e.target instanceof Node && !pop.current?.contains(e.target) && !box.current?.contains(e.target))
        setSpot(null);
    };
    const leave = (e: Event): void => {
      if (!(e.target instanceof Node && pop.current?.contains(e.target))) setSpot(null);
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", leave, { capture: true });
    window.addEventListener("resize", leave);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("scroll", leave, { capture: true });
      window.removeEventListener("resize", leave);
    };
  }, [open]);

  return (
    <div ref={box}>
      <TextField
        label={label}
        hint={hint}
        error={error}
        value={text ?? shown(value)}
        placeholder="DD/MM/YYYY"
        inputMode="numeric"
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value);
          const iso = e.target.value.trim() === "" ? "" : parseTyped(e.target.value);
          if (iso !== null) onChange(iso);
        }}
        onBlur={() => setText(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && e.altKey) toggle();
        }}
        adornEnd={
          <IconButton
            label={`Pick ${label.toLowerCase()} from a calendar`}
            icon="calendar"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={toggle}
            className="mr-1 size-(--control-sm) text-(--text-secondary)"
          />
        }
      />
      {spot ? (
        <div
          ref={pop}
          id={id}
          popover={TOP_LAYER}
          role="dialog"
          aria-label={`Choose ${label.toLowerCase()}`}
          style={{ top: spot.top, left: spot.left }}
          className="fixed inset-auto m-0 w-[300px] rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-3 text-(--text-primary) shadow-e2"
        >
          <Calendar
            value={value}
            onClose={() => close(true)}
            onPick={(iso) => {
              onChange(iso);
              setText(null);
              close(true);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
