import type { ReactElement } from "react";
import type { useDecisions } from "../../hooks/useDecisions";
import { Toast } from "../ui/Toast";

// The Undo toast for approve and decline, placed above the tab bar on a phone.
export function UndoToast({ decisions }: { decisions: ReturnType<typeof useDecisions> }): ReactElement {
  const { toast } = decisions;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 grid place-items-center px-4 min-[900px]:bottom-6">
      {toast ? (
        <div className="pointer-events-auto">
          <Toast
            key={toast.requestId + toast.message}
            message={toast.message}
            actionLabel="Undo"
            onAction={() => decisions.undo(toast.requestId)}
            onClose={decisions.closeToast}
          />
        </div>
      ) : null}
    </div>
  );
}
