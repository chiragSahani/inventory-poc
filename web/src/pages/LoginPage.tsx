import { useRef, useState, type ReactElement } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import { push } from "../lib/motion";
import { homeFor, startSession, useAuth, type Role, type Session } from "../lib/auth";
import { AuthLayout } from "../components/AuthLayout";
import { EmailPasswordForm } from "../components/EmailPasswordForm";
import { SuccessCheck } from "../components/SuccessCheck";

type Step = "password" | "done";

const cell = "col-start-1 row-start-1";

interface FlowProps {
  onSignedIn: (session: Session) => void;
  onDone: () => void;
}

function LoginFlow({ onSignedIn, onDone }: FlowProps): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>("password");
  const [leaving, setLeaving] = useState<Step | null>(null);
  const [announce, setAnnounce] = useState("");

  useGSAP(
    () => {
      const from = root.current?.querySelector<HTMLElement>('[data-step="password"]');
      const to = root.current?.querySelector<HTMLElement>('[data-step="done"]');
      if (step !== "done" || !from || !to) return;
      push(from, to, 1).eventCallback("onComplete", () => setLeaving(null));
    },
    { scope: root, dependencies: [step] },
  );

  const signedIn = (session: Session): void => {
    setLeaving("password");
    setStep("done");
    setAnnounce("Signed in");
    onSignedIn(session);
  };

  return (
    <div ref={root} className="grid w-full">
      {step === "password" || leaving === "password" ? (
        <div data-step="password" className={cell}>
          <EmailPasswordForm onSignedIn={signedIn} />
        </div>
      ) : null}
      {step === "done" ? (
        <div data-step="done" className={cell}>
          <SuccessCheck onDone={onDone} />
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

export function LoginPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  // Set while the success check plays, so the redirect waits for it.
  const [signedInAs, setSignedInAs] = useState<Role | null>(null);

  // Already signed in (e.g. the silent refresh worked): skip the form.
  if (auth.status === "signedIn" && !signedInAs) {
    return <Navigate to={homeFor(auth.user.role)} replace />;
  }

  return (
    <AuthLayout>
      <LoginFlow
        onSignedIn={(session) => {
          setSignedInAs(session.user.role);
          startSession(session);
        }}
        onDone={() => {
          if (signedInAs) navigate(homeFor(signedInAs), { replace: true });
        }}
      />
    </AuthLayout>
  );
}
