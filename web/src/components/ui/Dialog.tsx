import { useEffect, useId, useRef, type ReactElement, type ReactNode } from "react";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** "bottom" is a sheet that sits at the bottom edge of the screen, for phones. */
  placement?: "center" | "bottom";
  /** 760px wide, for a dialog with a table or several steps. */
  wide?: boolean;
  children: ReactNode;
}

// Native <dialog>: showModal() gives the focus trap, Escape, inert page and focus return to the trigger.
export function Dialog({ open, onClose, title, placement = "center", wide = false, children }: DialogProps): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const centered = `m-auto w-[min(var(--dialog-width),calc(100%-2rem))] max-h-[calc(100dvh-2rem)] ${wide ? "[--dialog-width:760px]" : ""}`;
  const sheet = "mt-auto mb-0 w-full max-w-none max-h-[92dvh] rounded-b-none pb-[env(safe-area-inset-bottom)]";
  const position = placement === "bottom" ? sheet : centered;

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`${position} rounded-(--radius-2xl) border-0 bg-(--bg-surface) p-0 text-(--text-primary) shadow-e2 backdrop:bg-(--bg-inverse)/40`}
    >
      <div className="p-6">
        <h2 id={titleId} className="m-0 t-panel">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
