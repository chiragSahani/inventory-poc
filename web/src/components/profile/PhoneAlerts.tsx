import { useEffect, useState, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { phoneAlertState, turnOffPhoneAlerts, turnOnPhoneAlerts, type PhoneAlerts as State } from "../../lib/push";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";

const NOTE: Record<State, string> = {
  unsupported: "This browser can't show alerts. Use Chrome on Android, or Safari on iPhone.",
  "install-first": "On iPhone, tap Share, then Add to Home Screen. Open the app from there to turn alerts on.",
  blocked: "Alerts are blocked for this app. Allow notifications for it in the phone's settings, then come back.",
  off: "Get the choices below as alerts on this device, even when the app is closed.",
  on: "This device gets the choices below as alerts, even when the app is closed.",
};

export function PhoneAlerts(): ReactElement {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    phoneAlertState()
      .then(setState)
      .catch(() => setState("unsupported"));
  }, []);

  const run = (fn: () => Promise<State>): void => {
    setBusy(true);
    setError(null);
    fn()
      .then(setState)
      .catch((err: unknown) => setError(err instanceof HttpError ? err.message : "Couldn't change alerts on this device. Please try again."))
      .finally(() => setBusy(false));
  };

  return (
    <div className="mb-4 grid gap-3 border-b border-(--border-subtle) pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-xl">
          <span className="block t-body-medium text-(--text-primary)">Alerts on this device</span>
          <span className="block t-small text-(--text-secondary)">{state ? NOTE[state] : "Checking this device…"}</span>
        </div>
        {state === "off" ? (
          <Button icon="bell" loading={busy} onClick={() => run(turnOnPhoneAlerts)}>
            Turn on alerts
          </Button>
        ) : null}
        {state === "on" ? (
          <Button variant="secondary" loading={busy} onClick={() => run(turnOffPhoneAlerts)}>
            Turn off
          </Button>
        ) : null}
      </div>
      {error ? <Alert bare message={error} /> : null}
    </div>
  );
}
