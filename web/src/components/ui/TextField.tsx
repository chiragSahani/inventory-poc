import { FIELD_FOCUS } from "./fieldStyles";
import { useId, type ComponentProps, type ReactElement, type ReactNode } from "react";

interface TextFieldProps extends Omit<ComponentProps<"input">, "size"> {
  label: string;
  hint?: string;
  error?: string;
  mono?: boolean;
  size?: "md" | "lg";
  /** Shows an asterisk after the label; screen readers hear "required" from the input instead. */
  requiredMark?: boolean;
  /** Drawn inside the field at the left, e.g. "+91" or an icon. */
  adornStart?: ReactNode;
  /** Drawn inside the field at the right, e.g. a Show password button. It must be able to take clicks. */
  adornEnd?: ReactNode;
}

export function TextField({
  label,
  hint,
  error,
  mono = false,
  size = "md",
  requiredMark = false,
  adornStart,
  adornEnd,
  className = "",
  ...input
}: TextFieldProps): ReactElement {
  const generated = useId();
  const id = input.id ?? generated;
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="block t-small-medium text-(--text-secondary)">
        {label}
        {requiredMark ? (
          <span aria-hidden="true" className="text-(--text-brand)">
            {" *"}
          </span>
        ) : null}
      </label>
      <div className="relative mt-1">
        {adornStart ? <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center t-body text-(--text-secondary)">{adornStart}</span> : null}
        <input
          {...input}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className={`block w-full rounded-(--radius-lg) border bg-(--bg-surface) ${FIELD_FOCUS} text-(--text-primary) placeholder:text-(--text-secondary) disabled:bg-(--bg-muted) disabled:text-(--text-disabled) read-only:bg-(--bg-sunken) ${adornStart ? "pl-12" : "pl-3"} ${adornEnd ? "pr-12" : "pr-3"} ${size === "lg" ? "min-h-(--control-lg) t-h3" : "min-h-(--control-md) t-body"} ${mono ? "t-mono" : "font-[inherit]"} ${error ? "border-(--danger-fg)" : "border-(--border-strong)"}`}
        />
        {adornEnd ? <span className="absolute inset-y-0 right-0 grid place-items-center">{adornEnd}</span> : null}
      </div>
      {note ? (
        <p id={noteId} className={`m-0 mt-1 t-caption ${error ? "text-(--danger-fg)" : "text-(--text-secondary)"}`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
