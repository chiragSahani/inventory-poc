import type { ButtonHTMLAttributes, ReactElement } from "react";

const base =
  "inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[12px] border-0 px-4 font-[inherit] text-[15px] font-semibold disabled:cursor-default disabled:opacity-40";

export function PrimaryButton({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>): ReactElement {
  return <button type="button" {...props} className={`${base} bg-primary text-on-primary ${className}`} />;
}

export function SecondaryButton({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>): ReactElement {
  return <button type="button" {...props} className={`${base} bg-well text-label ${className}`} />;
}

export function Spinner(): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70"
    />
  );
}

export function Banner({ text }: { text: string }): ReactElement {
  return (
    <p role="alert" className="m-0 rounded-[12px] bg-well px-3.5 py-3 text-[14px] text-danger">
      {text}
    </p>
  );
}
