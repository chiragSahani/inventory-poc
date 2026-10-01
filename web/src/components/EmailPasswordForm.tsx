import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { useGSAP } from "@gsap/react";
import { intro, shake } from "../lib/motion";
import type { Session } from "../lib/auth";
import { useLogin, type LoginError, type LoginFailure } from "../hooks/useLogin";
import { useCountdown } from "../hooks/useCountdown";
import { FieldGroup, FieldRow } from "./FieldGroup";
import { FormMessage } from "./FormMessage";
import { SubmitButton } from "./SubmitButton";
import { BrandGlyph } from "./BrandGlyph";
import { Switch } from "./Switch";

type Mode = "password" | "code";

const COMING_SOON = "Coming soon. WhatsApp codes aren't connected yet, so use your password for now.";
const inputClass =
  "min-w-0 flex-1 border-0 bg-transparent py-[13px] font-[inherit] text-[17px] text-label caret-accent outline-none placeholder:text-label-4";
const linkClass = "min-h-[44px] cursor-pointer border-0 bg-transparent text-accent";

// Keeps the last 10 digits, so a pasted "+91 98000 00003" still works.
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(-10);
  return digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
}

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function failureText(failure: LoginFailure): string {
  if (failure.kind === "locked") return "Too many tries. Wait a moment, then try again.";
  if (failure.kind === "offline") return "Can't reach the server. Check your connection and try again.";
  const base = "That number and password don't match.";
  if (failure.triesLeft === null) return base;
  return `${base} ${failure.triesLeft} ${failure.triesLeft === 1 ? "try" : "tries"} left.`;
}

function EyeIcon(): ReactElement {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function PhonePasswordForm({ onSignedIn }: { onSignedIn: (s: Session) => void }): ReactElement {
  const root = useRef<HTMLElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("password");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  // ponytail: UI-only until the login contract accepts a "remember" flag.
  const [keep, setKeep] = useState(true);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const login = useLogin();
  const { left, start } = useCountdown();
  const locked = left > 0;

  const { contextSafe } = useGSAP({ scope: root });
  useGSAP(
    () => {
      if (root.current) intro(root.current);
    },
    { scope: root },
  );

  const clearError = (): void => {
    if (locked) return;
    setFailure(null);
    setHint(null);
  };

  const onFail = (err: LoginError): void => {
    const f = err.failure;
    setFailure(f);
    if (f.kind === "locked") start(f.retryAfter);
    if (f.kind !== "wrong") return;
    contextSafe(() => {
      if (groupRef.current) shake(groupRef.current);
    })();
    pwRef.current?.focus();
    pwRef.current?.select();
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (login.isPending || locked) return;
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 10) return setHint("Enter your 10-digit phone number.");
    if (!password) return setHint("Enter your password.");
    login.mutate({ phone: `+91${digits}`, password }, { onSuccess: onSignedIn, onError: onFail });
  };

  const showFailure = failure && !(failure.kind === "locked" && !locked);
  const message = showFailure ? failureText(failure) : hint;
  const invalid = failure?.kind === "wrong";

  const tab = (value: Mode, text: string): ReactElement => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      onClick={() => setMode(value)}
      className="h-9 flex-1 cursor-pointer rounded-lg border-0 bg-transparent font-[inherit] text-[15px] font-medium text-label aria-selected:bg-segment-on aria-selected:font-semibold"
    >
      {text}
    </button>
  );

  return (
    <section ref={root} aria-labelledby="signin-title" className="flex flex-1 flex-col">
      <div
        data-icon
        aria-hidden="true"
        className="grid size-16 place-items-center rounded-icon bg-primary text-on-primary md:mx-auto lg:hidden"
      >
        <BrandGlyph size={32} />
      </div>
      <h1
        id="signin-title"
        data-intro
        className="mb-0 mt-5 text-[34px] font-bold leading-[1.1] tracking-[-0.022em] md:mt-[22px] md:text-[40px] md:font-semibold md:tracking-[-0.025em] lg:mt-0"
      >
        <span className="lg:hidden">Sign in</span>
        <span className="hidden lg:inline">Welcome back</span>
      </h1>
      <p data-intro className="mb-7 mt-1.5 text-[17px] leading-[1.4] text-label-2">
        Use the number your store owner added.
      </p>
      <div
        data-intro
        role="tablist"
        aria-label="Sign-in method"
        className="mb-7 hidden rounded-[11px] bg-segment p-[3px] lg:flex"
      >
        {tab("password", "Password")}
        {tab("code", "WhatsApp code")}
      </div>
      <form noValidate onSubmit={submit} className={mode === "code" ? "lg:hidden" : undefined}>
        <div data-intro>
          <FieldGroup groupRef={groupRef}>
            <FieldRow
              id="phone"
              label={
                <>
                  <span className="lg:hidden">Phone</span>
                  <span className="hidden lg:inline">Phone number</span>
                </>
              }
            >
              <span aria-hidden="true" className="text-[17px] text-label-3">
                +91
              </span>
              <input
                id="phone"
                aria-label="Phone number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98000 00000"
                value={phone}
                required
                aria-describedby="login-msg"
                className={inputClass}
                onChange={(e) => {
                  setPhone(formatPhone(e.target.value));
                  clearError();
                }}
              />
            </FieldRow>
            <FieldRow
              id="password"
              label="Password"
              invalid={invalid}
              aside={
                <button
                  type="button"
                  className={`${linkClass} min-h-0 p-0 font-[inherit] text-[14px]`}
                  onClick={() => setMode("code")}
                >
                  Forgot password?
                </button>
              }
            >
              <input
                ref={pwRef}
                id="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                required
                aria-invalid={invalid}
                aria-describedby="login-msg"
                className={inputClass}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError();
                }}
              />
              <button
                type="button"
                aria-pressed={show}
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => setShow((s) => !s)}
                className="grid size-11 cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-label-3"
              >
                <EyeIcon />
              </button>
            </FieldRow>
          </FieldGroup>
        </div>
        <FormMessage id="login-msg" text={message} />
        <label
          data-intro
          htmlFor="keep"
          className="mt-6 flex min-h-[50px] cursor-pointer items-center justify-between gap-2.5 rounded-ui bg-row pl-4 pr-4 text-left text-[17px] md:hidden"
        >
          Keep me signed in
          <Switch id="keep" checked={keep} onChange={setKeep} />
        </label>
        <div data-intro>
          <SubmitButton
            label={locked ? `Try again in ${clock(left)}` : "Sign in"}
            pending={login.isPending}
            disabled={locked}
          />
        </div>
      </form>
      <button
        type="button"
        data-intro
        className={`${linkClass} mt-2 font-[inherit] text-[17px] md:text-[15px] lg:hidden`}
        onClick={() => setMode("code")}
      >
        Sign in with a WhatsApp code
      </button>
      <FormMessage id="code-msg" tone="info" text={mode === "code" ? COMING_SOON : null} />
    </section>
  );
}
