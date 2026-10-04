import type { ButtonHTMLAttributes, ReactElement, ReactNode } from "react";
import { Spinner } from "../Buttons";
import { Icon, type IconName } from "./Icon";

export type ButtonVariant = "primary" | "dark" | "secondary" | "tertiary" | "ghost" | "destructive";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: IconName;
  children: ReactNode;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-(--action-primary) text-(--text-inverse) hover:bg-(--action-primary-hover) active:bg-(--action-primary-pressed)",
  // For the top bar's "+ New": a quiet dark button so a page's own primary stays the only red one.
  dark: "bg-(--bg-inverse) text-(--text-inverse) hover:bg-(--text-secondary) active:bg-(--text-secondary)",
  secondary:
    "border border-(--border-strong) bg-transparent text-(--text-primary) hover:bg-(--bg-hover) active:bg-(--bg-pressed)",
  tertiary: "bg-transparent text-(--text-brand) hover:bg-(--bg-hover) active:bg-(--bg-pressed)",
  ghost: "bg-transparent text-(--text-primary) hover:bg-(--bg-hover) active:bg-(--bg-pressed)",
  destructive:
    "bg-(--danger-fg) text-(--text-inverse) hover:bg-(--action-primary-pressed) active:bg-(--action-primary-pressed)",
};

const sizes: Record<ButtonSize, string> = {
  sm: "min-h-(--control-sm) px-3",
  md: "min-h-(--control-md) px-4",
  lg: "min-h-(--control-lg) px-6",
};

const disabledStyle =
  "disabled:cursor-not-allowed disabled:border-transparent disabled:bg-(--bg-muted) disabled:text-(--text-disabled) disabled:active:scale-100";

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  children,
  className = "",
  disabled,
  type = "button",
  ...rest
}: ButtonProps): ReactElement {
  return (
    <button
      type={type}
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-(--radius-lg) font-[inherit] t-callout font-semibold transition-[background-color,transform] duration-(--motion-fast) ease-(--ease-ui) active:scale-[0.98] aria-busy:cursor-progress ${variants[variant]} ${sizes[size]} ${loading ? "" : disabledStyle} ${className}`}
    >
      <span className={`inline-flex items-center gap-2 ${loading ? "invisible" : ""}`}>
        {icon ? <Icon name={icon} size={18} /> : null}
        {children}
      </span>
      {loading ? (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      ) : null}
    </button>
  );
}
