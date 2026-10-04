import { useId, type ComponentProps, type ReactElement } from "react";

interface SelectProps extends Omit<ComponentProps<"select">, "size" | "onChange"> {
  label: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  size?: "md" | "lg";
}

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
      <label htmlFor={id} className="block t-subhead text-(--text-secondary)">
        {label}
      </label>
      <select
        {...select}
        id={id}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={`mt-1 block w-full cursor-pointer rounded-(--radius-lg) border bg-(--bg-surface) px-3 text-(--text-primary) ${size === "lg" ? "min-h-(--control-lg) t-panel" : "min-h-(--control-md) t-body"} ${error ? "border-(--danger-fg)" : "border-(--border-strong)"}`}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {note ? (
        <p id={noteId} className={`m-0 mt-1 t-footnote ${error ? "text-(--danger-fg)" : "text-(--text-secondary)"}`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
