import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { createVendor, updateVendor, validateVendor, vendorBody, type Vendor, type VendorValues } from "../../lib/vendors";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Stepper } from "../ui/Stepper";
import { TextField } from "../ui/TextField";

interface VendorDialogProps {
  open: boolean;
  /** The vendor being edited, or null to add a new one. */
  vendor: Vendor | null;
  onClose: () => void;
  onSaved: (vendor: Vendor, added: boolean) => void;
}

export function VendorDialog(props: VendorDialogProps): ReactElement {
  return (
    <Dialog open={props.open} onClose={props.onClose} title={props.vendor ? "Edit vendor" : "Add vendor"}>
      {props.open ? <VendorForm key={props.vendor?.id ?? "new"} {...props} /> : null}
    </Dialog>
  );
}

function VendorForm({ vendor, onClose, onSaved }: VendorDialogProps): ReactElement {
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<VendorValues>({
    name: vendor?.name ?? "",
    waPhone: vendor?.waPhone ?? "",
    gstin: vendor?.gstin ?? "",
    contactName: vendor?.contactName ?? "",
    email: vendor?.email ?? "",
    paymentTerms: vendor?.paymentTerms ?? "",
    leadDays: vendor?.leadDays ?? 7,
  });
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const errors = validateVendor(values);
  const set = <K extends keyof VendorValues>(key: K, value: VendorValues[K]): void => setValues((v) => ({ ...v, [key]: value }));
  const blur = (field: string) => (): void => setTouched((t) => new Set(t).add(field));
  const shown = (field: keyof typeof errors): string | undefined => (touched.has(field) ? errors[field] : undefined);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setTouched(new Set(["name", "waPhone", "gstin", "email"]));
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      const body = vendorBody(values);
      const saved = vendor ? await updateVendor(vendor.id, body) : await createVendor(body);
      onSaved(saved, vendor === null);
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't save the vendor. Your details are still here. Please try again.");
      setSaving(false);
    }
  };

  return (
    <form ref={form} onSubmit={(e) => void submit(e)} noValidate className="mt-4 grid gap-4">
      {problem ? <Alert bare message={problem} /> : null}
      <TextField label="Vendor name" value={values.name} onChange={(e) => set("name", e.target.value)} onBlur={blur("name")} error={shown("name")} autoComplete="off" required />
      <TextField label="WhatsApp number" value={values.waPhone} onChange={(e) => set("waPhone", e.target.value)} onBlur={blur("waPhone")} error={shown("waPhone")} hint="Optional. With the country code." inputMode="tel" autoComplete="off" />
      <TextField label="GSTIN" value={values.gstin} onChange={(e) => set("gstin", e.target.value)} onBlur={blur("gstin")} error={shown("gstin")} hint="Optional." mono autoComplete="off" />
      <TextField label="Contact person" value={values.contactName} onChange={(e) => set("contactName", e.target.value)} hint="Optional." autoComplete="off" />
      <TextField label="Email" type="email" value={values.email} onChange={(e) => set("email", e.target.value)} onBlur={blur("email")} error={shown("email")} hint="Optional." autoComplete="off" />
      <TextField label="Payment terms" value={values.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} hint="Optional. For example, 30 days." autoComplete="off" />
      <Stepper label="Lead time (days)" value={values.leadDays} min={0} max={365} onChange={(n) => set("leadDays", n)} />
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {vendor ? "Save changes" : "Add vendor"}
        </Button>
      </div>
    </form>
  );
}
