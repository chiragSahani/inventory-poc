import type { ReactElement } from "react";
import type { Mode } from "../../lib/scan";
import { Icon, type IconName } from "../ui/Icon";

interface ModeSwitchProps {
  mode: Mode;
  allowed: Mode[];
  onChange: (mode: Mode) => void;
}

const MODES: { value: Mode; name: string; title: string; text: string; icon: IconName }[] = [
  { value: "issue", name: "Issue", title: "Stock out", text: "Parts leave the store for a person or a job.", icon: "arrowUp" },
  { value: "receive", name: "Receive", title: "Stock in", text: "Parts arrive from a vendor or come back.", icon: "arrowDown" },
];

// The one decision that changes what a scan does, so it is always on screen and says what each side does.
// A role that may only do one of them sees that one, fixed.
export function ModeSwitch({ mode, allowed, onChange }: ModeSwitchProps): ReactElement {
  const choices = MODES.filter((m) => allowed.includes(m.value));
  const move = (index: number, step: number): void => {
    const next = choices[(index + step + choices.length) % choices.length];
    if (next) onChange(next.value);
  };
  return (
    <div role="radiogroup" aria-label="Mode" className="grid max-w-2xl grid-cols-2 gap-3">
      {choices.map((m, i) => {
        const selected = m.value === mode;
        return (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-label={m.name}
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(m.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") move(i, 1);
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(i, -1);
              else return;
              e.preventDefault();
            }}
            className={`flex cursor-pointer items-start gap-3 rounded-(--radius-xl) border p-4 text-left font-[inherit] transition-colors duration-(--motion-fast) ${selected ? "border-(--action-primary) bg-(--bg-selected) shadow-e1" : "border-(--border-default) bg-(--bg-surface) hover:bg-(--bg-hover)"}`}
          >
            <span className={`grid size-10 shrink-0 place-items-center rounded-(--radius-lg) ${selected ? "bg-(--action-primary) text-(--text-inverse)" : "bg-(--bg-muted) text-(--text-secondary)"}`}>
              <Icon name={m.icon} size={20} />
            </span>
            <span className="min-w-0">
              <span aria-hidden="true" className="block t-headline text-(--text-primary)">
                {m.title}
              </span>
              <span aria-hidden="true" className="mt-0.5 block t-callout text-(--text-secondary)">
                {m.text}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
