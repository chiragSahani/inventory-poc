import type { ReactElement } from "react";
import { useOnline } from "../hooks/useOnline";
import { Icon } from "./ui/Icon";

// Said once, at the top, so a person knows why a save is "waiting" or a list isn't updating.
export function OfflineBanner(): ReactElement | null {
  if (useOnline()) return null;
  return (
    <p role="status" className="m-0 flex items-center justify-center gap-2 bg-(--warning-bg) px-4 py-2 t-callout text-(--warning-fg)">
      <Icon name="alert" size={16} />
      You are offline. Counts and scans are kept on this device and sent when you are back.
    </p>
  );
}
