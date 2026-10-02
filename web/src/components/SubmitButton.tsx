import type { ReactElement } from "react";

interface Props {
  label: string;
  pendingLabel: string;
  pending: boolean;
  disabled: boolean;
}

// Primary action: 48px, filled `action`, hover `action-hover`, 98% on press, 150ms colour change only.
export function SubmitButton({ label, pendingLabel, pending, disabled }: Props): ReactElement {
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] border-0 bg-action font-[inherit] text-[15px] font-semibold text-on-action transition-colors duration-150 hover:bg-action-hover active:scale-[0.98] disabled:cursor-default disabled:opacity-45 disabled:hover:bg-action"
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="size-[18px] animate-spin rounded-full border-2 border-on-action border-t-transparent"
        />
      ) : null}
      {pending ? pendingLabel : label}
    </button>
  );
}
