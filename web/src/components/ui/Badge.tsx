import type { ReactElement, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-(--bg-muted) text-(--text-primary)",
  info: "bg-(--info-bg) text-(--info-fg)",
  success: "bg-(--success-bg) text-(--success-fg)",
  warning: "bg-(--warning-bg) text-(--warning-fg)",
  danger: "bg-(--danger-bg) text-(--danger-fg)",
  brand: "bg-(--bg-selected) text-(--text-brand)",
};

interface BadgeProps {
  tone?: BadgeTone;
  icon?: IconName;
  /** "sm" fits inside a 20px line of text, e.g. next to a row's title, without making the row taller. */
  size?: "sm" | "md";
  children: ReactNode;
}

export function Badge({ tone = "neutral", icon, size = "md", children }: BadgeProps): ReactElement {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-(--radius-md) ${size === "sm" ? "h-5 px-1.5 t-caption-medium" : "h-6 px-2 t-small-medium"} ${tones[tone]}`}
    >
      {icon ? <Icon name={icon} size={size === "sm" ? 12 : 14} /> : null}
      {children}
    </span>
  );
}
