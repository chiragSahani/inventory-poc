import { useRef, useState, type FormEvent, type ReactElement } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { intro, shake } from "../lib/motion";
import type { Session } from "../lib/auth";
import { z } from "zod";
import { useLogin, type LoginError, type LoginFailure } from "../hooks/useLogin";
import { useCountdown } from "../hooks/useCountdown";
import { FieldGroup, FieldRow } from "./FieldGroup";
import { FormMessage } from "./FormMessage";
import { SubmitButton } from "./SubmitButton";
import { BrandLogo, Tagline } from "./Brand";

type Mode = "password" | "code";

const emailSchema = z.email();
const COMING_SOON = "Coming soon. WhatsApp codes aren't connected yet, so use your password for now.";
const inputClass =
  "min-w-0 flex-1 border-0 bg-transparent py-3.5 font-[inherit] text-[16px] text-label caret-accent outline-none placeholder:text-label-3/70";

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function failureText(failure: LoginFailure): string {
  if (failure.kind === "locked") return "Too many tries. Wait a moment, then try again.";
  if (failure.kind === "offline") return "Can't reach the server. Check your connection and try again.";
  const base = "That email and password don't match.";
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

export function EmailPasswordForm({ onSignedIn }: { onSignedIn: (s: Session) => void }): ReactElement {
  const root = useRef<HTMLElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const login = useLogin();
  const { left, start } = useCountdown();
  const locked = left > 0;

  const { contextSafe } = useGSAP({ scope: root });
  useGSAP(
    () => {
      if (!root.current) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // After the backdrop scan has started, the sheet's contents follow.
      intro(root.current).delay(reduced ? 0 : 0.6);
    },
    { scope: root },
  );

  const choose = (next: Mode): void => {
    contextSafe(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      gsap.to(thumb.current, {
        xPercent: next === "password" ? 0 : 100,
        duration: reduced ? 0 : 0.4,
        ease: "back.out(1.4)",
      });
    })();
    setMode(next);
    setFailure(null);
    setHint(null);
  };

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
    if (login.isPending || locked || mode === "code") return;
    const address = email.trim().toLowerCase();
    if (!address) return setHint("Enter your email address.");
    if (!emailSchema.safeParse(address).success)
      return setHint("Enter a valid email address, like name@company.com.");
    if (!password) return setHint("Enter your password.");
    login.mutate({ email: address, password }, { onSuccess: onSignedIn, onError: onFail });
  };

  const showFailure = failure && !(failure.kind === "locked" && !locked);
  const message = showFailure ? failureText(failure) : hint;
  const invalid = failure?.kind === "wrong";
  const buttonLabel = locked ? `Try again in ${clock(left)}` : "Sign in";

  const tab = (value: Mode, text: string): ReactElement => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      onClick={() => choose(value)}
      className="relative z-10 cursor-pointer rounded-[11px] border-0 bg-transparent font-[inherit] text-[14px] font-medium text-label-2 transition-colors aria-selected:font-semibold aria-selected:text-label"
    >
      {text}
    </button>
  );

  return (
    <section ref={root} aria-labelledby="signin-title" className="flex flex-col">
      <div data-icon>
        <BrandLogo className="h-12" />
        <Tagline className="mt-3" />
      </div>
      <h1
        id="signin-title"
        data-intro
        className="mb-0 mt-6 text-[26px] font-semibold leading-[1.1] tracking-[-0.026em] md:text-[28px]"
      >
        Welcome back
      </h1>
      <p data-intro className="mb-6 mt-2 text-[15px] leading-[1.4] text-label-2">
        Use the email your store owner added.
      </p>
      <div
        data-intro
        role="tablist"
        aria-label="Sign-in method"
        className="relative grid h-11 grid-cols-2 rounded-[14px] bg-track p-1 shadow-seg"
      >
        <span
          ref={thumb}
          aria-hidden="true"
          className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-[11px] bg-fill shadow-thumb"
        />
        {tab("password", "Password")}
        {tab("code", "WhatsApp code")}
      </div>
      <form noValidate onSubmit={submit}>
        <div data-intro>
          <FieldGroup groupRef={groupRef}>
            <FieldRow id="email" label="Email">
              <input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="name@company.com"
                value={email}
                required
                aria-describedby="login-msg"
                className={inputClass}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearError();
                }}
              />
            </FieldRow>
            {mode === "password" ? (
              <FieldRow
                id="password"
                label="Password"
                invalid={invalid}
                aside={
                  <button
                    type="button"
                    onClick={() => choose("code")}
                    className="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[13px] font-medium text-accent hover:underline"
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
                  className="grid size-11 cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-label-3 hover:text-label"
                >
                  <EyeIcon />
                </button>
              </FieldRow>
            ) : null}
          </FieldGroup>
        </div>
        <FormMessage id="login-msg" text={message} />
        <FormMessage id="code-msg" tone="info" text={mode === "code" ? COMING_SOON : null} />
        <div data-intro>
          <SubmitButton
            label={mode === "code" ? "Send code" : buttonLabel}
            pending={login.isPending}
            disabled={locked && mode === "password"}
          />
        </div>
      </form>
      <p data-intro className="mb-0 mt-5 text-center text-[13px] text-label-3">
        Accounts are added by the store owner.
      </p>
    </section>
  );
}
