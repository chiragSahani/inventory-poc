import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { z } from "zod";
import type { Session } from "../lib/auth";
import { useLogin, type LoginError, type LoginFailure } from "../hooks/useLogin";
import { useCountdown } from "../hooks/useCountdown";
import { AlertIcon, TextField } from "./TextField";
import { SubmitButton } from "./SubmitButton";

const emailSchema = z.email();

// One wording for a bad email and a bad password: never say which was wrong.
function bannerText(failure: LoginFailure): string {
  if (failure.kind === "locked") return "Too many attempts. Try again in a few minutes.";
  if (failure.kind === "offline") return "Can't reach the server. Check your connection and try again.";
  return "That email and password do not match. Check them and try again.";
}

interface FieldErrors {
  email?: string;
  password?: string;
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email) errors.email = "Enter your email address.";
  else if (!emailSchema.safeParse(email).success)
    errors.email = "Enter a valid email address, like name@company.com.";
  if (!password) errors.password = "Enter your password.";
  return errors;
}

export function EmailPasswordForm({ onSignedIn }: { onSignedIn: (s: Session) => void }): ReactElement {
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [forgot, setForgot] = useState(false);
  const login = useLogin();
  const { left, start } = useCountdown();
  const locked = left > 0;

  const onFail = (err: LoginError): void => {
    const f = err.failure;
    setFailure(f);
    if (f.kind === "locked") start(f.retryAfter);
    if (f.kind !== "wrong") return;
    // Keep the email, clear the password and put the cursor back in it once the fields are enabled again.
    setPassword("");
    window.setTimeout(() => pwRef.current?.focus(), 0);
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (login.isPending || locked) return;
    const address = email.trim().toLowerCase();
    const found = validate(address, password);
    setErrors(found);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return pwRef.current?.focus();
    setFailure(null);
    login.mutate({ email: address, password }, { onSuccess: onSignedIn, onError: onFail });
  };

  const showBanner = failure !== null && !(failure.kind === "locked" && !locked);

  return (
    <section aria-labelledby="signin-title">
      <h1
        id="signin-title"
        className="m-0 text-center text-[28px] font-semibold leading-[1.1] tracking-[-0.026em] text-ink"
      >
        Welcome back
      </h1>
      <p className="m-0 mt-2 text-center text-[14px] font-semibold text-brand-text">
        Spare Parts Inventory Management
      </p>
      <p className="m-0 mt-2 text-center text-[14px] leading-[1.5] text-ink-muted">
        Sign in to securely manage stock, inventory transactions, and warehouse operations.
      </p>
      <form noValidate onSubmit={submit} className="mt-8">
        {showBanner ? (
          <p
            role="alert"
            className="m-0 mb-6 flex gap-2 rounded-[12px] bg-danger-bg px-4 py-3 text-[14px] leading-5 text-danger-text"
          >
            <AlertIcon />
            {bannerText(failure)}
          </p>
        ) : null}
        <div className="grid gap-5">
          <TextField
            id="email"
            label="Email"
            type="email"
            inputRef={emailRef}
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            error={errors.email}
            disabled={login.isPending}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((x) => ({ ...x, email: undefined }));
              if (!locked) setFailure(null);
            }}
          />
          <div>
            <TextField
              id="password"
              label="Password"
              type="password"
              inputRef={pwRef}
              autoComplete="current-password"
              required
              value={password}
              error={errors.password}
              disabled={login.isPending}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors((x) => ({ ...x, password: undefined }));
                if (!locked) setFailure(null);
              }}
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setForgot(true)}
                className="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[13px] font-medium text-ink-muted hover:text-brand-text hover:underline"
              >
                Forgot password?
              </button>
            </div>
          </div>
        </div>
        {forgot ? (
          <p
            role="status"
            className="m-0 mt-5 rounded-[12px] bg-sidebar px-4 py-3 text-center text-[14px] leading-5 text-ink"
          >
            Ask your admin to reset your password.
          </p>
        ) : null}
        <SubmitButton
          label="Sign in"
          pendingLabel="Signing in..."
          pending={login.isPending}
          disabled={locked}
        />
      </form>
    </section>
  );
}
