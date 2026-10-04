import type { ReactElement } from "react";
import type { Part } from "../../lib/parts";

export function Stock({ part, className = "" }: { part: Part; className?: string }): ReactElement {
  return <span className={`tabular-nums ${part.onHand === 0 ? "text-danger" : ""} ${className}`}>{part.onHand}</span>;
}
