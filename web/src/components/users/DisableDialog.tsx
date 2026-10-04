import type { ReactElement } from "react";
import type { UserRow } from "../../lib/users";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

interface DisableDialogProps {
  user: UserRow;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DisableDialog({ user, saving, onCancel, onConfirm }: DisableDialogProps): ReactElement {
  return (
    <Dialog open onClose={onCancel} title={`Disable ${user.name}?`}>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">
        They'll be signed out and can't sign in until you enable them.
      </p>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" loading={saving} onClick={onConfirm}>
          Disable
        </Button>
      </div>
    </Dialog>
  );
}
