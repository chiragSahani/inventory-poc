import { useState, type ReactElement } from "react";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

interface DeclineDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function DeclineDialog({ open, onCancel, onConfirm }: DeclineDialogProps): ReactElement {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onClose={onCancel} title="Decline this request?">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(reason.trim());
          setReason("");
        }}
      >
        <label className="mt-4 block t-small-medium text-(--text-secondary)" htmlFor="decline-reason">
          Reason (optional)
        </label>
        <textarea
          id="decline-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={500}
          className="mt-1 block w-full resize-none rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) p-3 font-[inherit] t-body text-(--text-primary)"
        />
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="destructive" type="submit">
            Decline request
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
