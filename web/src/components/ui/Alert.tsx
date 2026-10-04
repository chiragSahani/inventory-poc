import type { ReactElement } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";

interface AlertProps {
  message: string;
  onRetry?: () => void;
}

export function Alert({ message, onRetry }: AlertProps): ReactElement {
  return (
    <div
      role="alert"
      className="m-4 flex flex-wrap items-center gap-3 rounded-(--radius-lg) bg-(--danger-bg) px-4 py-3 t-callout text-(--danger-fg)"
    >
      <Icon name="alert" size={18} />
      <span className="flex-1">{message}</span>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
