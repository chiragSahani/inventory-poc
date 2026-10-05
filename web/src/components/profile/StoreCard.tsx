import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { SERVICE_LEVELS, saveStore, storeBody, storeChanged, storeValuesOf, validateStore, type StoreSettings, type StoreValues } from "../../lib/profile";
import { BrandLogo } from "../Brand";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";
import { SectionCard } from "./SectionCard";

interface StoreCardProps {
  store: StoreSettings;
  onSaved: (store: StoreSettings) => void;
}

export function StoreCard({ store, onSaved }: StoreCardProps): ReactElement {
  const form = useRef<HTMLFormElement>(null);
  const base = storeValuesOf(store);
  const [values, setValues] = useState<StoreValues>(base);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dirty = storeChanged(values, base);
  const errors = validateStore(values);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent): void => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof StoreValues>(key: K, value: StoreValues[K]): void => setValues((v) => ({ ...v, [key]: value }));
  const blur = (field: string) => (): void => setTouched((t) => new Set(t).add(field));
  const shown = (field: keyof typeof errors): string | undefined => (touched.has(field) ? errors[field] : undefined);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setTouched(new Set(["name", "gstin", "deadStockDays"]));
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      onSaved(await saveStore(storeBody(values)));
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't save the store details. They are still here. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form ref={form} onSubmit={(e) => void submit(e)} noValidate>
      <SectionCard
        id="store"
        title="Store"
        description="The business details used on purchase orders and reports. Only the owner can change them."
        footer={
          <>
            <span aria-live="polite" className="mr-auto t-caption text-(--text-secondary)">
              {dirty ? "You have unsaved changes" : ""}
            </span>
            <Button variant="secondary" disabled={!dirty || saving} onClick={() => setValues(base)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!dirty} loading={saving}>
              Save changes
            </Button>
          </>
        }
      >
        {problem ? <Alert bare message={problem} /> : null}
        <div className={`grid gap-4 min-[600px]:grid-cols-2 ${problem ? "mt-4" : ""}`}>
          <TextField label="Store name" requiredMark required value={values.name} onChange={(e) => set("name", e.target.value)} onBlur={blur("name")} error={shown("name")} autoComplete="organization" />
          <TextField label="GSTIN" mono value={values.gstin} onChange={(e) => set("gstin", e.target.value)} onBlur={blur("gstin")} error={shown("gstin")} hint="15 characters. Optional." autoComplete="off" />
          <TextField label="Address" value={values.address} onChange={(e) => set("address", e.target.value)} className="min-[600px]:col-span-2" autoComplete="street-address" />
          <TextField label="Dead-stock threshold (days)" inputMode="numeric" value={values.deadStockDays} onChange={(e) => set("deadStockDays", e.target.value)} onBlur={blur("deadStockDays")} error={shown("deadStockDays")} hint="A part that has not moved for this long is called dead stock." />
          <Select
            label="Default service level"
            value={String(values.serviceLevel)}
            options={SERVICE_LEVELS.map((n) => ({ value: String(n), label: `${n}%` }))}
            onChange={(v) => set("serviceLevel", Number(v))}
            hint="How sure you want to be of not running out when reorder levels are suggested."
          />
          <div className="min-[600px]:col-span-2">
            <p className="m-0 t-small-medium text-(--text-secondary)">Logo</p>
            <div className="mt-1 flex items-center gap-4 rounded-(--radius-lg) border border-(--border-subtle) bg-(--bg-subtle) p-4">
              <BrandLogo className="h-8 w-auto" />
              <p className="m-0 t-caption text-(--text-secondary)">The Accretion logo is used on the sign-in page and the menu. Changing it is not available yet.</p>
            </div>
          </div>
        </div>
      </SectionCard>
    </form>
  );
}
