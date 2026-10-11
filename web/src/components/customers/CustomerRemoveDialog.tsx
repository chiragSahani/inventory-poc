import { useState, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { deleteCustomer, type Customer } from "../../lib/customers";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

interface Props {
  customer: Customer | null;
  onClose: () => void;
  onDone: (customer: Customer) => void;
}

export function CustomerRemoveDialog({ customer, onClose, onDone }: Props): ReactElement {
  return (
    <Dialog open={customer !== null} onClose={onClose} title={customer ? `Remove ${customer.name}?` : "Remove customer"}>
      {customer ? <Body key={customer.id} customer={customer} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  );
}

function Body({ customer, onClose, onDone }: Props & { customer: Customer }): ReactElement {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await deleteCustomer(customer.id);
      onDone(customer);
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't remove the customer. Please try again.");
      setBusy(false);
    }
  };
  return (
    <>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">They come off the list. Parts already given to them stay in the history.</p>
      {problem ? <Alert bare message={problem} /> : null}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="destructive" loading={busy} onClick={() => void run()}>
          Remove customer
        </Button>
      </div>
    </>
  );
}
