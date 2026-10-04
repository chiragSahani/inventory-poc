import { useState, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { deleteVendor, updateVendor, type Vendor } from "../../lib/vendors";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { TextField } from "../ui/TextField";

export type VendorAction = "blacklist" | "reinstate" | "delete";

interface VendorConfirmDialogProps {
  vendor: Vendor | null;
  action: VendorAction;
  onClose: () => void;
  onDone: (vendor: Vendor, action: VendorAction) => void;
}

const TITLE: Record<VendorAction, (name: string) => string> = {
  blacklist: (n) => `Blacklist ${n}?`,
  reinstate: (n) => `Reinstate ${n}?`,
  delete: (n) => `Delete ${n}?`,
};

const TEXT: Record<VendorAction, string> = {
  blacklist: "It stays in the list, marked Blacklisted. You can't order from it or add it to parts until you reinstate it.",
  reinstate: "You can order from it and add it to parts again.",
  delete: "This takes the vendor off the list and off every part. A vendor you have ordered from can't be deleted: blacklist it instead.",
};

const BUTTON: Record<VendorAction, string> = { blacklist: "Blacklist vendor", reinstate: "Reinstate vendor", delete: "Delete vendor" };

// One dialog for the three actions that need a second look. Blacklisting asks for a reason, which is shown on the list.
export function VendorConfirmDialog({ vendor, action, onClose, onDone }: VendorConfirmDialogProps): ReactElement {
  return (
    <Dialog open={vendor !== null} onClose={onClose} title={vendor ? TITLE[action](vendor.name) : "Vendor"}>
      {vendor ? <Body key={`${vendor.id}-${action}`} vendor={vendor} action={action} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  );
}

function Body({ vendor, action, onClose, onDone }: Omit<VendorConfirmDialogProps, "vendor"> & { vendor: Vendor }): ReactElement {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      if (action === "delete") await deleteVendor(vendor.id);
      else {
        const why = reason.trim();
        await updateVendor(vendor.id, action === "blacklist" ? { blacklisted: true, ...(why ? { blacklistReason: why } : {}) } : { blacklisted: false });
      }
      onDone(vendor, action);
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't do that. Please try again.");
      setBusy(false);
    }
  };

  return (
    <>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">{TEXT[action]}</p>
      {action === "blacklist" ? (
        <TextField className="mt-4" label="Reason" hint="Optional. Shown on the vendor list." value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} autoComplete="off" />
      ) : null}
      {problem ? <Alert bare message={problem} /> : null}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant={action === "reinstate" ? "primary" : "destructive"} loading={busy} onClick={() => void run()}>
          {BUTTON[action]}
        </Button>
      </div>
    </>
  );
}
