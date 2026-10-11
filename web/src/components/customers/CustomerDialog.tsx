import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { DUPLICATE_CUSTOMER, createCustomer, customerBody, updateCustomer, validateCustomer, type Customer, type CustomerValues } from "../../lib/customers";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { TextField } from "../ui/TextField";

interface CustomerDialogProps {
  open: boolean;
  /** The customer being edited, or null to add a new one. */
  customer: Customer | null;
  onClose: () => void;
  onSaved: (customer: Customer, added: boolean) => void;
}

export function CustomerDialog(props: CustomerDialogProps): ReactElement {
  return (
    <Dialog open={props.open} onClose={props.onClose} title={props.customer ? "Edit customer" : "Add customer"}>
      {props.open ? <CustomerForm key={props.customer?.id ?? "new"} {...props} /> : null}
    </Dialog>
  );
}

function CustomerForm({ customer, onClose, onSaved }: CustomerDialogProps): ReactElement {
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<CustomerValues>({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    email: customer?.email ?? "",
    gstin: customer?.gstin ?? "",
    address: customer?.address ?? "",
    notes: customer?.notes ?? "",
  });
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const errors = validateCustomer(values);
  const set = <K extends keyof CustomerValues>(key: K, value: string): void => {
    setValues((v) => ({ ...v, [key]: value }));
    if (key === "name") setDuplicate(false);
  };
  const blur = (field: string) => (): void => setTouched((t) => new Set(t).add(field));
  const typed = touched.has("name") ? errors.name : undefined;
  const nameError = duplicate ? DUPLICATE_CUSTOMER : typed;

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setTouched(new Set(["name", "email"]));
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      const body = customerBody(values);
      const saved = customer ? await updateCustomer(customer.id, body) : await createCustomer(body);
      onSaved(saved, customer === null);
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) setDuplicate(true);
      else setProblem(err instanceof HttpError ? err.message : "Couldn't save the customer. Your details are still here. Please try again.");
      setSaving(false);
    }
  };

  return (
    <form ref={form} onSubmit={(e) => void submit(e)} noValidate className="mt-4 grid gap-4">
      {problem ? <Alert bare message={problem} /> : null}
      <TextField label="Customer name" value={values.name} onChange={(e) => set("name", e.target.value)} onBlur={blur("name")} error={nameError} autoComplete="off" required />
      <TextField label="Phone" value={values.phone} onChange={(e) => set("phone", e.target.value)} hint="Optional." inputMode="tel" autoComplete="off" />
      <TextField label="Email" type="email" value={values.email} onChange={(e) => set("email", e.target.value)} onBlur={blur("email")} error={touched.has("email") ? errors.email : undefined} hint="Optional." autoComplete="off" />
      <TextField label="GSTIN" value={values.gstin} onChange={(e) => set("gstin", e.target.value)} hint="Optional." mono autoComplete="off" />
      <TextField label="Address" value={values.address} onChange={(e) => set("address", e.target.value)} hint="Optional." autoComplete="off" />
      <TextField label="Notes" value={values.notes} onChange={(e) => set("notes", e.target.value)} hint="Optional." autoComplete="off" />
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {customer ? "Save changes" : "Add customer"}
        </Button>
      </div>
    </form>
  );
}
