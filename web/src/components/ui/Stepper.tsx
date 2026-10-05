import { useId, type ReactElement } from "react";
import { FIELD_FOCUS } from "./fieldStyles";
import { IconButton } from "./IconButton";

interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Shown under the control while the value is at the maximum, e.g. "Only 3 on hand." */
  maxHint?: string;
  /** Always shown under the control. */
  hint?: string;
  /** Put the cursor in the number, selected, so the person can type the count at once. */
  autoFocus?: boolean;
  size?: "md" | "lg";
}

export const clampQty = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? Math.trunc(value) : min));

export function Stepper({ label, value, onChange, min = 1, max = Number.MAX_SAFE_INTEGER, maxHint, hint, autoFocus = false, size = "md" }: StepperProps): ReactElement {
  const id = useId();
  const large = size === "lg";
  const box = large ? "size-(--control-lg)" : "size-(--control-md)";
  const set = (n: number): void => onChange(clampQty(n, min, max));
  return (
    <div role="group" aria-labelledby={id}>
      <span id={id} className="block t-small-medium text-(--text-secondary)">
        {label}
      </span>
      <div className="mt-1 flex items-center gap-2">
        <IconButton label={`Decrease ${label.toLowerCase()}`} icon="minus" disabled={value <= min} onClick={() => set(value - 1)} className={`${box} border border-(--border-strong)`} />
        <input
          aria-labelledby={id}
          inputMode="numeric"
          autoFocus={autoFocus}
          onFocus={autoFocus ? (e) => e.target.select() : undefined}
          value={value}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, "")))}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") set(value + 1);
            else if (e.key === "ArrowDown") set(value - 1);
            else return;
            e.preventDefault();
          }}
          className={`${large ? "min-h-(--control-lg) w-24 t-display" : "min-h-(--control-md) w-20 t-h3"} rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) ${FIELD_FOCUS} text-center font-semibold tabular text-(--text-primary)`}
        />
        <IconButton label={`Increase ${label.toLowerCase()}`} icon="plus" disabled={value >= max} onClick={() => set(value + 1)} className={`${box} border border-(--border-strong)`} />
      </div>
      {hint ? <p className="m-0 mt-1 t-caption text-(--text-secondary)">{hint}</p> : null}
      {maxHint && value >= max ? <p className="m-0 mt-1 t-caption text-(--text-secondary)">{maxHint}</p> : null}
    </div>
  );
}
