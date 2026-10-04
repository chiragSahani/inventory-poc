import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { HttpError } from "../../lib/http";
import { CODE_RE, NEW_CATEGORY, categoryOf, validateAdd, type AddErrors, type AddValues } from "../../lib/partAdd";
import { codeTaken, createPart, nextCodeOptions, type Part } from "../../lib/parts";
import type { Vendor } from "../../lib/vendors";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Select } from "../ui/Select";
import { Stepper } from "../ui/Stepper";
import { TextField } from "../ui/TextField";

interface AddPartDialogProps {
  open: boolean;
  categories: string[];
  /** Vendors that can be picked: the blacklisted ones are left out. */
  vendors: Vendor[];
  /** On a phone the dialog is a sheet that fills the screen. */
  sheet: boolean;
  /** A code to start with, e.g. the one that was just scanned and found no part. */
  initialCode?: string;
  onClose: () => void;
  onSaved: (part: Part, printLabel: boolean) => void;
}

const EMPTY: AddValues = { name: "", partNo: "", category: "", newCategory: "", rack: "", qty: 0, reorderAt: 0, code: "", tracking: "bulk", vendorIds: [] };
const CHECK_DELAY_MS = 300;

export function AddPartDialog(props: AddPartDialogProps): ReactElement {
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Add part" placement={props.sheet ? "bottom" : "center"}>
      {props.open ? <AddPartForm {...props} /> : null}
    </Dialog>
  );
}

function AddPartForm({ categories, vendors, initialCode, onClose, onSaved }: AddPartDialogProps): ReactElement {
  const suggested = useQuery(nextCodeOptions()).data?.code ?? "";
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<AddValues>({ ...EMPTY, code: initialCode ?? "" });
  const [edited, setEdited] = useState(initialCode !== undefined);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [taken, setTaken] = useState(false);
  const [printAfter, setPrintAfter] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const code = edited ? values.code : suggested;
  const current = { ...values, code };
  const errors: AddErrors = validateAdd(current, taken);

  // The code is checked as it is typed. The suggested code is not checked: the server hands it out when the part is saved.
  useEffect(() => {
    const typed = code.trim();
    if (!edited || !CODE_RE.test(typed) || typed === suggested) return;
    let stale = false;
    const timer = setTimeout(() => void codeTaken(typed).then((t) => !stale && setTaken(t), () => undefined), CHECK_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
      setTaken(false);
    };
  }, [code, edited, suggested]);

  const set = <K extends keyof AddValues>(key: K, value: AddValues[K]): void => setValues((v) => ({ ...v, [key]: value }));
  const blur = (field: string) => (): void => setTouched((t) => new Set(t).add(field));
  // A code that is taken is said at once, as it is typed; every other error waits for the person to leave the field.
  const shown = (field: keyof AddErrors): string | undefined => {
    const early = field === "code" && taken;
    return touched.has(field) || early ? errors[field] : undefined;
  };

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setTouched(new Set(["name", "newCategory", "code"]));
    if (Object.keys(errors).length > 0) {
      // Wait for the errors to be drawn, then move to the first one.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      const category = categoryOf(current);
      const part = await createPart({
        name: current.name.trim(),
        ...(current.partNo.trim() ? { partNo: current.partNo.trim() } : {}),
        ...(category ? { category } : {}),
        ...(current.rack.trim() ? { rack: current.rack.trim() } : {}),
        tracking: current.tracking,
        ...(current.vendorIds.length > 0 ? { supplierIds: current.vendorIds } : {}),
        minStock: current.reorderAt,
        openingStock: current.qty,
        ...(edited && code.trim() !== suggested ? { sku: code.trim() } : {}),
      });
      onSaved(part, printAfter);
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) setTaken(true);
      setProblem(err instanceof HttpError ? err.message : "Couldn't save the part. Your details are still here. Please try again.");
      setSaving(false);
    }
  };

  return (
    <form ref={form} onSubmit={(e) => void submit(e)} noValidate className="mt-4 grid max-h-[70dvh] gap-4 overflow-y-auto px-1 pb-1">
      {problem ? <Alert bare message={problem} /> : null}
      <TextField label="Part name" value={values.name} onChange={(e) => set("name", e.target.value)} onBlur={blur("name")} error={shown("name")} autoComplete="off" required />
      <TextField label="Part number" value={values.partNo} onChange={(e) => set("partNo", e.target.value)} mono autoComplete="off" />
      <Select
        label="Category"
        value={values.category}
        placeholder="No category"
        onChange={(v) => set("category", v)}
        options={[...categories.map((c) => ({ value: c, label: c })), { value: NEW_CATEGORY, label: "Add new category" }]}
      />
      {values.category === NEW_CATEGORY ? (
        <TextField label="New category" value={values.newCategory} onChange={(e) => set("newCategory", e.target.value)} onBlur={blur("newCategory")} error={shown("newCategory")} autoComplete="off" />
      ) : null}
      <Select
        label="Part size"
        value={values.tracking}
        hint={values.tracking === "bulk" ? "One label for the whole box. You enter the count by hand." : "A label on each piece."}
        onChange={(v) => set("tracking", v === "serial" ? "serial" : "bulk")}
        options={[
          { value: "bulk", label: "Small (one label for the box)" },
          { value: "serial", label: "Big (a label on each piece)" },
        ]}
      />
      {vendors.length > 0 ? (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="t-subhead text-(--text-secondary)">Vendors</legend>
          <div className="mt-1 flex flex-wrap gap-x-5">
            {vendors.map((v) => (
              <label key={v.id} className="flex min-h-(--control-md) cursor-pointer items-center gap-2 t-callout">
                <input
                  type="checkbox"
                  checked={values.vendorIds.includes(v.id)}
                  onChange={(e) => set("vendorIds", e.target.checked ? [...values.vendorIds, v.id] : values.vendorIds.filter((id) => id !== v.id))}
                  className="size-5 cursor-pointer accent-(--action-primary)"
                />
                {v.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <TextField label="Rack" value={values.rack} onChange={(e) => set("rack", e.target.value)} mono autoComplete="off" />
      <div className="flex flex-wrap gap-6">
        <Stepper label="Quantity on hand" value={values.qty} min={0} max={1_000_000} onChange={(n) => set("qty", n)} />
        <Stepper label="Reorder at" value={values.reorderAt} min={0} max={1_000_000} onChange={(n) => set("reorderAt", n)} />
      </div>
      <TextField
        label="Code"
        value={code}
        onChange={(e) => {
          setEdited(true);
          set("code", e.target.value);
        }}
        onBlur={blur("code")}
        error={shown("code")}
        hint="Made for you. Change it only if the part already has a code."
        mono
        autoComplete="off"
      />
      <label className="flex min-h-(--control-md) cursor-pointer items-center gap-3 t-callout">
        <input type="checkbox" checked={printAfter} onChange={(e) => setPrintAfter(e.target.checked)} className="size-5 cursor-pointer accent-(--action-primary)" />
        Print label after saving
      </label>
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Add part
        </Button>
      </div>
    </form>
  );
}
