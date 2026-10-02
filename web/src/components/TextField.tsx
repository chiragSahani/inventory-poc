import { useState, type InputHTMLAttributes, type ReactElement, type ReactNode, type Ref } from "react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> {
  id: string;
  label: string;
  error?: string;
  labelAside?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
}

function AlertIcon(): ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="mt-px shrink-0"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </svg>
  );
}

export function EyeIcon({ off }: { off: boolean }): ReactElement {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

export { AlertIcon };

// 48px field, label always above (never a placeholder). `type="password"` adds the Show/Hide button.
export function TextField({
  id,
  label,
  error,
  labelAside,
  inputRef,
  type = "text",
  ...input
}: Props): ReactElement {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  // The stroke is its own layer on top of the field, so autofill or the input can never paint over it.
  const stroke = error
    ? "border-danger-text group-focus-within:shadow-[inset_0_0_0_1px_var(--danger-text)]"
    : "border-input-line group-hover:border-control group-focus-within:border-focus group-focus-within:shadow-[inset_0_0_0_1px_var(--focus-ring)]";
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[14px] font-semibold leading-5 text-ink">
          {label}
        </label>
        {labelAside}
      </div>
      <div className="group relative flex h-12 items-center overflow-hidden rounded-[12px] bg-surface pl-3.5 pr-1 has-[:disabled]:opacity-45">
        <input
          {...input}
          ref={inputRef}
          id={id}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-w-0 flex-1 border-0 bg-transparent py-3 font-[inherit] text-[16px] text-ink outline-none placeholder:text-ink-muted disabled:cursor-not-allowed"
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-[12px] border ${stroke}`}
        />
        {isPassword ? (
          <button
            type="button"
            aria-label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
            disabled={input.disabled}
            onClick={() => setShown((s) => !s)}
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent text-ink-muted hover:text-ink disabled:cursor-not-allowed"
          >
            <EyeIcon off={shown} />
          </button>
        ) : null}
      </div>
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="m-0 mt-2 flex gap-1.5 text-[13px] leading-[18px] text-danger-text"
        >
          <AlertIcon />
          {error}
        </p>
      ) : null}
    </div>
  );
}
