import type { ReactElement } from "react";
import { formatNumber } from "../../lib/format";
import { Icon, type IconName } from "./Icon";

interface Option<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  /** A number shown after the label, e.g. how many rows the choice would show. */
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Option<T>[];
  size?: "md" | "lg";
  block?: boolean;
  /** Scrolls sideways instead of wrapping, for a narrow screen. */
  scroll?: boolean;
}

// A radio group drawn as segments: arrow keys move the choice, Tab enters and leaves once.
export function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
  size = "md",
  block = false,
  scroll = false,
}: SegmentedControlProps<T>): ReactElement {
  const height = size === "lg" ? "min-h-(--control-lg)" : "min-h-(--control-md)";
  const move = (index: number, step: number): void => {
    const next = options[(index + step + options.length) % options.length];
    if (next) onChange(next.value);
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`gap-1 rounded-(--radius-lg) bg-(--bg-sunken) p-1 ${block ? "flex w-full" : "inline-flex"} ${scroll ? "max-w-full overflow-x-auto" : ""}`}
    >
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") move(i, 1);
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(i, -1);
              else return;
              e.preventDefault();
            }}
            className={`${height} inline-flex flex-1 shrink-0 cursor-pointer whitespace-nowrap items-center justify-center gap-2 rounded-(--radius-md) border-0 px-5 font-[inherit] t-body font-semibold transition-[background-color,box-shadow] duration-(--motion-fast) ease-(--ease-ui) ${selected ? "bg-(--bg-surface) text-(--text-primary) shadow-e1" : "bg-transparent text-(--text-secondary) hover:bg-(--bg-hover)"}`}
          >
            {o.icon ? <Icon name={o.icon} size={20} /> : null}
            {o.label}
            {o.count === undefined ? null : <span className="tabular t-footnote font-medium text-(--text-secondary)">{formatNumber(o.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}
