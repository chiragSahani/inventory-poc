import type { ReactElement, ReactNode, Ref } from "react";

interface GroupProps {
  groupRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

// Phone: one inset grouped card. 760px+: separate bordered fields. 1000px+: labels above.
export function FieldGroup({ groupRef, children }: GroupProps): ReactElement {
  return (
    <div
      ref={groupRef}
      className="overflow-hidden rounded-ui bg-row text-left md:flex md:flex-col md:gap-3.5 md:overflow-visible md:rounded-none md:bg-transparent lg:gap-5"
    >
      {children}
    </div>
  );
}

interface RowProps {
  id: string;
  label: ReactNode;
  invalid?: boolean;
  aside?: ReactNode;
  children: ReactNode;
}

export function FieldRow({ id, label, invalid = false, aside, children }: RowProps): ReactElement {
  const labelTone = invalid
    ? "text-danger lg:text-label"
    : "text-label group-focus-within:text-accent md:text-label-2 lg:text-label lg:group-focus-within:text-label";
  const rowTone = invalid ? "md:border-danger" : "md:border-field md:focus-within:border-accent";
  return (
    <div
      className={`group relative flex min-h-[50px] items-center gap-2.5 bg-row pl-4 pr-1 not-first:ml-4 not-first:border-t-[0.5px] not-first:border-separator not-first:pl-0 md:rounded-ui md:border md:transition-[border-color,box-shadow] md:focus-within:ring-[3px] md:focus-within:ring-accent/22 md:not-first:ml-0 md:not-first:border-t md:not-first:pl-4 lg:mt-7 lg:h-[52px] ${rowTone}`}
    >
      <label
        htmlFor={id}
        className={`w-[84px] shrink-0 text-[17px] transition-colors md:w-[78px] md:text-[15px] lg:absolute lg:-top-7 lg:left-0 lg:w-auto lg:font-medium ${labelTone}`}
      >
        {label}
      </label>
      {children}
      {aside ? <div className="absolute -top-7 right-0 hidden lg:block">{aside}</div> : null}
    </div>
  );
}
