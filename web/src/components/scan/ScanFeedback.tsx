import type { ReactElement } from "react";
import type { Scan } from "../../hooks/useScan";
import { UNDO_WINDOW_MS } from "../../lib/scan";
import { Toast } from "../ui/Toast";

// The screen-reader announcements and the Undo toast. The toast sits at the bottom on desktop and at
// the top on a phone, where the bottom is taken by the result sheet and the tab bar.
export function ScanFeedback({ scan, position }: { scan: Scan; position: "bottom" | "top" }): ReactElement {
  const { session } = scan;
  const toast = session.toast;
  const place = position === "top" ? "top-[calc(var(--control-lg)+env(safe-area-inset-top)+0.5rem)]" : "bottom-6";
  return (
    <>
      <div aria-live="polite" className="sr-only">
        {session.announcement}
      </div>
      <div className={`pointer-events-none fixed inset-x-0 z-50 grid place-items-center px-4 ${place}`}>
        {toast ? (
          <div className="pointer-events-auto">
            <Toast
              key={toast.key}
              message={toast.message}
              detail={toast.detail}
              actionLabel={toast.undo ? "Undo" : undefined}
              durationMs={UNDO_WINDOW_MS}
              onAction={() => void session.undoToast()}
              onClose={session.closeToast}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
