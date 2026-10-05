import { useId, type ComponentProps, type ReactElement } from "react";
import { FIELD_FOCUS } from "./fieldStyles";
import { Icon } from "./Icon";

interface SelectProps extends Omit<ComponentProps<"select">, "size" | "onChange"> {
  label: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  size?: "sm" | "md" | "lg";
}

const SIZES = { sm: "min-h-8 t-body", md: "min-h-(--control-md) t-body", lg: "min-h-(--control-lg) t-h3" } as const;

export function Select({
  label,
  options,
  onChange,
  placeholder,
  hint,
  error,
  size = "md",
  className = "",
  ...select
}: SelectProps): ReactElement {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="block t-small-medium text-(--text-secondary)">
        {label}
      </label>
      <div className="relative mt-1">
        <select
          {...select}
          id={id}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className={`block w-full cursor-pointer appearance-none rounded-(--radius-lg) border bg-(--bg-surface) pr-10 pl-3 text-(--text-primary) disabled:cursor-not-allowed disabled:bg-(--bg-muted) disabled:text-(--text-disabled) ${FIELD_FOCUS} ${SIZES[size]} ${error ? "border-(--danger-fg)" : "border-(--border-strong)"}`}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon name="chevronDown" size={18} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-(--text-secondary)" />
      </div>
      {note ? (
        <p id={noteId} className={`m-0 mt-1 t-caption ${error ? "text-(--danger-fg)" : "text-(--text-secondary)"}`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
