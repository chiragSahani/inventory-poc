import { useEffect, useRef, type ReactElement } from "react";

interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  /** Read out by screen readers: the box has no visible text. */
  label: string;
}

// The label gives the box a 44px target; the box itself is the native control.
export function Checkbox({ checked, indeterminate = false, onChange, label }: CheckboxProps): ReactElement {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label className="inline-grid size-(--control-md) cursor-pointer place-items-center">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 cursor-pointer accent-(--action-primary)"
      />
    </label>
  );
}
