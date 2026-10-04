import type { ReactElement, ReactNode } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";

export type AlertTone = "danger" | "warning" | "info";

const tones: Record<AlertTone, string> = {
  danger: "bg-(--danger-bg) text-(--danger-fg)",
  warning: "bg-(--warning-bg) text-(--warning-fg)",
  info: "bg-(--info-bg) text-(--info-fg)",
};

interface AlertProps {
  message: ReactNode;
  tone?: AlertTone;
  onRetry?: () => void;
  /** Extra actions, e.g. buttons or a link. */
  actions?: ReactNode;
  /** No outer margin, for use inside a card that already has padding. */
  bare?: boolean;
}

export function Alert({ message, tone = "danger", onRetry, actions, bare = false }: AlertProps): ReactElement {
  return (
    <div
      role={tone === "info" ? "status" : "alert"}
      className={`flex flex-wrap items-center gap-3 rounded-(--radius-lg) px-4 py-3 t-callout ${bare ? "" : "m-4"} ${tones[tone]}`}
    >
      <Icon name="alert" size={18} />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
      {actions}
    </div>
  );
}
