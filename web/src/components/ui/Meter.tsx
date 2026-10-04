import type { ReactElement } from "react";

export type MeterTone = "success" | "warning" | "danger" | "brand";

const fills: Record<MeterTone, string> = {
  success: "text-(--success-fg)",
  warning: "text-(--warning-fg)",
  danger: "text-(--danger-fg)",
  brand: "text-(--action-primary)",
};

interface MeterProps {
  value: number;
  max: number;
  label: string;
  tone?: MeterTone;
}

export function Meter({ value, max, label, tone = "success" }: MeterProps): ReactElement {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className="w-full overflow-hidden rounded-full bg-(--bg-sunken)"
    >
      <svg aria-hidden="true" className={`block h-(--meter-height) w-full ${fills[tone]}`}>
        <rect width={`${pct}%`} height="100%" rx="50%" fill="currentColor" />
      </svg>
    </div>
  );
}
