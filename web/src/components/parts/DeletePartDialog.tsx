import { useState, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { deletePart, type Part } from "../../lib/parts";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

interface DeletePartDialogProps {
  part: Part | null;
  onClose: () => void;
  onDeleted: (part: Part) => void;
}

export function DeletePartDialog({ part, onClose, onDeleted }: DeletePartDialogProps): ReactElement {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = (): void => {
    setProblem(null);
    onClose();
  };
  const remove = async (): Promise<void> => {
    if (!part) return;
    setBusy(true);
    setProblem(null);
    try {
      await deletePart(part.sku);
      onDeleted(part);
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't delete the part. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={part !== null} onClose={close} title={part ? `Delete ${part.name}?` : "Delete part"}>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">
        This takes the part off the list for good. A part that has stock history can't be deleted.
      </p>
      {problem ? <Alert bare message={problem} /> : null}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={close}>
          Cancel
        </Button>
        <Button variant="destructive" icon="trash" loading={busy} onClick={() => void remove()}>
          Delete part
        </Button>
      </div>
    </Dialog>
  );
}
