import { useState, type FormEvent, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { whenOf } from "../../lib/format";
import { changePassword, passwordChecks, passwordStrength, type Profile, type Strength } from "../../lib/profile";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { Meter, type MeterTone } from "../ui/Meter";
import { Switch } from "../ui/Switch";
import { TextField } from "../ui/TextField";
import { SectionCard } from "./SectionCard";

const TONE: Record<Strength, MeterTone> = { weak: "danger", fair: "warning", strong: "success" };
const VALUE: Record<Strength, number> = { weak: 1, fair: 2, strong: 3 };

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  error?: string;
  describedBy?: string;
}

function PasswordField({ label, value, onChange, autoComplete, error, describedBy }: PasswordFieldProps): ReactElement {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      label={label}
      type={shown ? "text" : "password"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete}
      error={error}
      aria-describedby={describedBy}
      adornEnd={
        <IconButton
          label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`}
          icon={shown ? "eyeOff" : "eye"}
          aria-pressed={shown}
          onClick={() => setShown((s) => !s)}
          className="size-(--control-sm)"
        />
      }
    />
  );
}

interface PasswordCardProps {
  profile: Profile;
  onChanged: () => void;
}

export function PasswordCard({ profile, onChanged }: PasswordCardProps): ReactElement {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);
  const [currentError, setCurrentError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const checks = passwordChecks(next, profile.email);
  const strength = passwordStrength(next, profile.email);
  const mismatch = again !== "" && again !== next ? "The two passwords don't match." : undefined;
  const ready = current !== "" && checks.every((c) => c.ok) && again === next && !saving;

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    setProblem(null);
    setCurrentError(undefined);
    try {
      await changePassword({ current, next });
      setCurrent("");
      setNext("");
      setAgain("");
      onChanged();
    } catch (err) {
      const message = err instanceof HttpError ? err.message : "Couldn't change the password. Please try again.";
      if (err instanceof HttpError && err.status === 400 && /current password/i.test(message)) setCurrentError(message);
      else setProblem(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <SectionCard
        id="security"
        title="Password & security"
        description="Change your password and see where you last signed in."
        footer={
          <Button type="submit" disabled={!ready} loading={saving}>
            Update password
          </Button>
        }
      >
        {problem ? <Alert bare message={problem} /> : null}
        <div className={`grid max-w-md gap-4 ${problem ? "mt-4" : ""}`}>
          <PasswordField label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" error={currentError} />
          <PasswordField label="New password" value={next} onChange={setNext} autoComplete="new-password" describedBy="password-rules" />
          <div id="password-rules">
            <Meter value={next === "" ? 0 : VALUE[strength]} max={3} tone={TONE[strength]} label={`Password strength: ${next === "" ? "none yet" : strength}`} />
            <p className="m-0 mt-1 t-footnote text-(--text-secondary)">{next === "" ? "Strength shows as you type." : `Strength: ${strength}`}</p>
            <ul className="m-0 mt-2 grid list-none gap-1 p-0">
              {checks.map((c) => (
                <li key={c.id} className="flex items-center gap-2 t-footnote text-(--text-secondary)">
                  <Icon name={c.ok ? "check" : "close"} size={14} className={c.ok ? "text-(--success-fg)" : "text-(--text-disabled)"} />
                  {c.label}
                  <span className="sr-only">{c.ok ? " (done)" : " (not yet)"}</span>
                </li>
              ))}
            </ul>
          </div>
          <PasswordField label="Confirm new password" value={again} onChange={setAgain} autoComplete="new-password" error={mismatch} />
        </div>

        <div className="mt-6 flex items-start justify-between gap-4 border-t border-(--border-subtle) pt-4">
          <div className="min-w-0">
            <p className="m-0 flex items-center gap-2 t-callout font-semibold text-(--text-primary)">
              Two-step sign-in <Badge>Coming soon</Badge>
            </p>
            <p className="m-0 mt-1 t-footnote text-(--text-secondary)">Ask for a code sent to your email when signing in on a new device. Recommended for the owner.</p>
          </div>
          <Switch checked={false} disabled onChange={() => undefined} label="Ask for a code when signing in on a new device" />
        </div>

        <p className="m-0 mt-4 t-footnote text-(--text-secondary)">
          Last sign-in: {profile.signIn ? `${whenOf(profile.signIn.at)} · ${profile.signIn.device}` : "not available for this session"}
        </p>
      </SectionCard>
    </form>
  );
}
