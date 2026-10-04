import type { InputHTMLAttributes, ReactElement, ReactNode, SelectHTMLAttributes } from "react";

const well =
  "h-11 w-full rounded-[12px] border-0 bg-well px-3.5 font-[inherit] text-[15px] text-label caret-accent outline-none placeholder:text-label-3 focus-visible:shadow-field-focus";

function describedBy(id: string, error?: string, hint?: string): string | undefined {
  if (error) return `${id}-err`;
  return hint ? `${id}-hint` : undefined;
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

// Soft "well" field: label above, error below. Errors are tied to the input with aria-describedby.
export function Field({ id, label, error, hint, className = "", ...input }: FieldProps): ReactElement {
  const note = describedBy(id, error, hint);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block px-0.5 text-[13px] font-medium text-label-2">
        {label}
      </label>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note}
        className={`${well} ${error ? "shadow-field-error" : ""}`}
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="m-0 mt-1.5 px-0.5 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      {!error && hint ? (
        <p id={`${id}-hint`} className="m-0 mt-1.5 px-0.5 text-[12px] text-label-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  id: string;
  label: string;
  children: ReactNode;
}

export function Select({ id, label, children, className = "", ...select }: SelectProps): ReactElement {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block px-0.5 text-[13px] font-medium text-label-2">
        {label}
      </label>
      <select {...select} id={id} className={`${well} cursor-pointer pr-8`}>
        {children}
      </select>
    </div>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  hint?: string;
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: SegmentedProps<T>): ReactElement {
  return (
    <div>
      <span id={`seg-${label}`} className="mb-1.5 block px-0.5 text-[13px] font-medium text-label-2">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`seg-${label}`}
        className="flex gap-1 rounded-[12px] bg-well p-1"
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className="min-h-[36px] flex-1 cursor-pointer rounded-[9px] border-0 bg-transparent px-2 font-[inherit] text-[13px] font-medium text-label-2 aria-checked:bg-fill aria-checked:font-semibold aria-checked:text-label aria-checked:shadow-thumb"
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint ? <p className="m-0 mt-1.5 px-0.5 text-[12px] text-label-3">{hint}</p> : null}
    </div>
  );
}
