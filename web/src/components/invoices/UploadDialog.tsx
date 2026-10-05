import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { INVOICES_KEY, uploadInvoice, type InvoiceType } from "../../lib/invoices";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { SegmentedControl } from "../ui/SegmentedControl";
import { TextField } from "../ui/TextField";

interface Errors {
  file?: string;
  supplier?: string;
  number?: string;
}

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

export function UploadDialog({ open, onClose }: { open: boolean; onClose: () => void }): ReactElement {
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [type, setType] = useState<InvoiceType>("tax");
  const [errors, setErrors] = useState<Errors>({});
  const upload = useMutation({
    mutationFn: uploadInvoice,
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: INVOICES_KEY });
      toast(result.message);
      onClose();
      navigate(`/invoices/${encodeURIComponent(result.id)}`);
    },
  });

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get("file");
    const next: Errors = {};
    if (!(file instanceof File) || file.size === 0) next.file = "Choose the PDF or a photo of the invoice.";
    if (!String(data.get("supplier") ?? "").trim()) next.supplier = "Enter the supplier's name.";
    if (!String(data.get("invoiceNo") ?? "").trim()) next.number = "Enter the invoice number.";
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      form.current?.querySelector<HTMLElement>(`[data-field="${first}"] input`)?.focus();
      return;
    }
    data.set("type", type);
    upload.mutate(data);
  };

  return (
    <Dialog open={open} onClose={onClose} title="Upload invoice">
      <form ref={form} noValidate onSubmit={submit} className="mt-4 grid gap-5">
        <p className="m-0 t-body text-(--text-secondary)">Add an invoice that didn't come in through the mailbox.</p>
        {upload.isError ? <Alert bare message={upload.error.message} /> : null}
        <div data-field="file">
          <TextField label="File" name="file" type="file" accept={ACCEPT} hint="PDF, JPG, PNG or WebP, up to 10 MB" error={errors.file} required className="[&_input]:py-2" />
        </div>
        <div data-field="supplier">
          <TextField label="Supplier" name="supplier" autoComplete="organization" error={errors.supplier} required />
        </div>
        <div data-field="number">
          <TextField label="Invoice number" name="invoiceNo" autoComplete="off" mono error={errors.number} required />
        </div>
        <div>
          <p className="m-0 mb-1 t-small-medium text-(--text-secondary)" aria-hidden="true">
            Type
          </p>
          <SegmentedControl
            label="Type"
            value={type}
            onChange={setType}
            block
            options={[
              { value: "tax", label: "Tax invoice" },
              { value: "proforma", label: "Proforma" },
            ]}
          />
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon="upload" loading={upload.isPending}>
            Upload invoice
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
