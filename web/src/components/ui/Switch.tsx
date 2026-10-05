import type { ReactElement } from "react";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** What the switch controls. Read out with "on" or "off". */
  label: string;
  disabled?: boolean;
}

// A button with role="switch": Space or Enter flips it. The 44px target is the button; the track is drawn inside.
export function Switch({ checked, onChange, label, disabled = false }: SwitchProps): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-grid min-h-(--control-md) min-w-(--control-md) cursor-pointer place-items-center border-0 bg-transparent p-0 disabled:cursor-not-allowed"
    >
      <span
        aria-hidden="true"
        className={`relative inline-block h-6 w-10 rounded-full transition-colors duration-(--motion-toggle) ease-(--ease-ui) ${checked ? "bg-(--action-primary)" : "bg-(--border-strong)"} ${disabled ? "opacity-50" : ""}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-(--bg-surface) shadow-e1 transition-transform duration-(--motion-toggle) ease-(--ease-ui) ${checked ? "translate-x-4" : ""}`}
        />
      </span>
    </button>
  );
}
