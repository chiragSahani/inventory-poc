import type { ReactElement } from "react";
import { Icon } from "../../ui/Icon";

export const STEPS = ["Upload", "Match columns", "Check", "Done"] as const;
export type Step = (typeof STEPS)[number];

const DOT = {
  active: "bg-(--action-primary) text-(--text-inverse)",
  done: "bg-(--success-bg) text-(--success-fg)",
  todo: "bg-(--bg-muted) text-(--text-secondary)",
} as const;

const stateOf = (i: number, at: number): keyof typeof DOT => {
  if (i === at) return "active";
  return i < at ? "done" : "todo";
};

// Every step has its name in text. A finished step has a check, the current one a red dot with its number.
export function StepIndicator({ current }: { current: Step }): ReactElement {
  const at = STEPS.indexOf(current);
  return (
    <ol aria-label="Import steps" className="m-0 mt-4 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
      {STEPS.map((step, i) => {
        const done = i < at;
        const active = i === at;
        const dot = DOT[stateOf(i, at)];
        return (
          <li key={step} aria-current={active ? "step" : undefined} className="flex items-center gap-2">
            <span aria-hidden="true" className={`grid size-6 place-items-center rounded-full t-footnote font-semibold tabular ${dot}`}>
              {done ? <Icon name="check" size={14} /> : i + 1}
            </span>
            <span className={`t-callout ${active ? "font-semibold text-(--text-primary)" : "text-(--text-secondary)"}`}>
              {step}
              {done ? <span className="sr-only"> (done)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
