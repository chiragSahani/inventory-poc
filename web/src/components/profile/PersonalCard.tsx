import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { personalBody, personalChanged, personalOf, saveProfile, validatePersonal, type PersonalValues, type Profile } from "../../lib/profile";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { TextField } from "../ui/TextField";
import { SectionCard } from "./SectionCard";

interface PersonalCardProps {
  profile: Profile;
  onSaved: (profile: Profile) => void;
}

export function PersonalCard({ profile, onSaved }: PersonalCardProps): ReactElement {
  const form = useRef<HTMLFormElement>(null);
  const base = personalOf(profile);
  const [values, setValues] = useState<PersonalValues>(base);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [serverError, setServerError] = useState<{ field: "phone"; message: string } | null>(null);
  const dirty = personalChanged(values, base);
  const errors = validatePersonal(values);

  // Closing or reloading the tab with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent): void => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof PersonalValues>(key: K, value: PersonalValues[K]): void => {
    setValues((v) => ({ ...v, [key]: value }));
    if (key === "phone") setServerError(null);
  };
  const blur = (field: string) => (): void => setTouched((t) => new Set(t).add(field));
  const shown = (field: keyof PersonalValues): string | undefined => {
    if (field === "phone" && serverError) return serverError.message;
    return touched.has(field) ? errors[field] : undefined;
  };

  const cancel = (): void => {
    setValues(base);
    setTouched(new Set());
    setServerError(null);
    setProblem(null);
  };

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setTouched(new Set(["firstName", "lastName", "phone"]));
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      onSaved(await saveProfile(personalBody(values)));
    } catch (err) {
      const message = err instanceof HttpError ? err.message : "Couldn't save your details. They are still here. Please try again.";
      if (err instanceof HttpError && (err.status === 409 || /phone/i.test(message))) setServerError({ field: "phone", message });
      else setProblem(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form ref={form} onSubmit={(e) => void submit(e)} noValidate>
      <SectionCard
        id="profile"
        title="Personal information"
        description="How your name appears on requests, approvals, stock movements and messages sent to suppliers."
        footer={
          <>
            <span aria-live="polite" className="mr-auto t-footnote text-(--text-secondary)">
              {dirty ? "You have unsaved changes" : ""}
            </span>
            <Button variant="secondary" disabled={!dirty || saving} onClick={cancel}>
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
          <TextField label="First name" requiredMark required value={values.firstName} onChange={(e) => set("firstName", e.target.value)} onBlur={blur("firstName")} error={shown("firstName")} autoComplete="given-name" />
          <TextField label="Last name" requiredMark required value={values.lastName} onChange={(e) => set("lastName", e.target.value)} onBlur={blur("lastName")} error={shown("lastName")} autoComplete="family-name" />
          <TextField label="Phone" adornStart="+91" inputMode="tel" value={values.phone} onChange={(e) => set("phone", e.target.value)} onBlur={blur("phone")} error={shown("phone")} hint="Used for WhatsApp alerts." autoComplete="tel-national" />
          <TextField label="Job title" value={values.jobTitle} maxLength={80} onChange={(e) => set("jobTitle", e.target.value)} hint="Optional, for example Store manager." autoComplete="organization-title" />
          <TextField
            label="Email"
            value={profile.email ?? ""}
            readOnly
            adornEnd={<Icon name="lockSimple" size={18} className="mr-3 text-(--text-secondary)" />}
            hint="Your sign-in address. Ask an admin to change it."
            className="min-[600px]:col-span-2"
          />
        </div>
      </SectionCard>
    </form>
  );
}
