import type { ReactElement, ReactNode, Ref } from "react";

export function FieldGroup({
  groupRef,
  children,
}: {
  groupRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}): ReactElement {
  return (
    <div ref={groupRef} className="mt-6 flex flex-col gap-[18px] text-left">
      {children}
    </div>
  );
}

interface RowProps {
  id: string;
  label: string;
  invalid?: boolean;
  aside?: ReactNode;
  children: ReactNode;
}

// Solid fill on the glass, never glass on glass. Label above, optional link beside it.
export function FieldRow({ id, label, invalid = false, aside, children }: RowProps): ReactElement {
  const box = invalid ? "shadow-field-error" : "shadow-field focus-within:shadow-field-focus";
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between px-0.5">
        <label
          htmlFor={id}
          className={`text-[13px] font-medium transition-colors ${invalid ? "text-danger" : "text-label-2"}`}
        >
          {label}
        </label>
        {aside}
      </div>
      <div
        className={`flex h-[52px] items-center gap-2 rounded-[14px] bg-fill pl-4 pr-1 transition-shadow ${box}`}
      >
        {children}
      </div>
    </div>
  );
}
