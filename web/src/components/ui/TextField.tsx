import { useId, type ComponentProps, type ReactElement } from "react";

interface TextFieldProps extends Omit<ComponentProps<"input">, "size"> {
  label: string;
  hint?: string;
  error?: string;
  mono?: boolean;
  size?: "md" | "lg";
  /** Shows an asterisk after the label; screen readers hear "required" from the input instead. */
  requiredMark?: boolean;
}

export function TextField({
  label,
  hint,
  error,
  mono = false,
  size = "md",
  requiredMark = false,
  className = "",
  ...input
}: TextFieldProps): ReactElement {
  const generated = useId();
  const id = input.id ?? generated;
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="block t-subhead text-(--text-secondary)">
        {label}
        {requiredMark ? (
          <span aria-hidden="true" className="text-(--text-brand)">
            {" *"}
          </span>
        ) : null}
      </label>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={`mt-1 block w-full rounded-(--radius-lg) border bg-(--bg-surface) px-3 text-(--text-primary) placeholder:text-(--text-secondary) disabled:bg-(--bg-muted) disabled:text-(--text-disabled) ${size === "lg" ? "min-h-(--control-lg) t-panel" : "min-h-(--control-md) t-body"} ${mono ? "t-mono" : "font-[inherit]"} ${error ? "border-(--danger-fg)" : "border-(--border-strong)"}`}
      />
      {note ? (
        <p id={noteId} className={`m-0 mt-1 t-footnote ${error ? "text-(--danger-fg)" : "text-(--text-secondary)"}`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
