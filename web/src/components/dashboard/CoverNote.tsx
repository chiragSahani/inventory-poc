import type { ReactElement } from "react";
import { Tooltip } from "../ui/Tooltip";
import { coverText } from "./format";

// "~5 days", with the reason a prediction is made. Shown on hover and keyboard focus, and read out to screen readers.
export function CoverNote({ days, reason }: { days: number; reason: string }): ReactElement {
  return (
    <Tooltip label={reason}>
      <span tabIndex={0} aria-label={`${coverText(days)}. ${reason}`} className="cursor-help rounded-(--radius-sm) underline decoration-dotted underline-offset-4 tabular">
        {coverText(days)}
      </span>
    </Tooltip>
  );
}
