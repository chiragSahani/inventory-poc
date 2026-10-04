import type { ReactElement } from "react";
import { formatNumber } from "../../lib/format";

interface Tab<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  tabs: Tab<T>[];
  /** Ties each tab to the panel it controls: panel id is `${id}-panel`. */
  id: string;
}

export const tabId = (id: string, value: string): string => `${id}-tab-${value}`;

// Arrow keys move and select (automatic activation); Home and End jump; Tab leaves the list once.
export function Tabs<T extends string>({ label, value, onChange, tabs, id }: TabsProps<T>): ReactElement {
  const go = (index: number): void => {
    const next = tabs[(index + tabs.length) % tabs.length];
    if (!next) return;
    onChange(next.value);
    document.getElementById(tabId(id, next.value))?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto">
      {tabs.map((t, i) => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            id={tabId(id, t.value)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${id}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") go(i + 1);
              else if (e.key === "ArrowLeft") go(i - 1);
              else if (e.key === "Home") go(0);
              else if (e.key === "End") go(tabs.length - 1);
              else return;
              e.preventDefault();
            }}
            className={`inline-flex min-h-(--control-md) cursor-pointer items-center gap-2 whitespace-nowrap rounded-(--radius-lg) border-0 px-4 font-[inherit] t-body font-semibold transition-colors duration-(--motion-fast) ease-(--ease-ui) ${selected ? "bg-(--bg-surface) text-(--text-brand) shadow-e1" : "bg-transparent text-(--text-secondary) hover:bg-(--bg-hover)"}`}
          >
            {t.label}
            {t.count === undefined ? null : (
              <span className={`rounded-full px-2 t-footnote font-semibold tabular ${selected ? "bg-(--bg-selected) text-(--text-brand)" : "bg-(--bg-muted) text-(--text-primary)"}`}>
                {formatNumber(t.count)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
