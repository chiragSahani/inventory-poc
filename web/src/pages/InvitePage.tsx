import { useState, type FormEvent, type ReactElement } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { sendJson } from "../lib/http";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { TextField } from "../components/ui/TextField";

// Where the invite and password reset emails link to: set a password, then sign in.
export function InvitePage(): ReactElement {
  const { token = "" } = useParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const accept = useMutation({
    mutationFn: () => sendJson<{ email: string | null }>("/api/auth/invite/accept", "POST", { token, password }),
  });

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setError(undefined);
    accept.mutate();
  };

  if (accept.isSuccess) {
    return (
      <AuthLayout>
        <h1 className="m-0 t-title text-(--text-primary)">Password set</h1>
        <p className="m-0 mt-2 t-body text-(--text-secondary)">
          Sign in{accept.data.email ? ` with ${accept.data.email}` : ""} and your new password.
        </p>
        <Link
          to="/login"
          className="mt-6 inline-flex min-h-(--control-lg) items-center justify-center rounded-(--radius-lg) bg-(--action-primary) px-6 t-callout font-semibold text-(--text-inverse) no-underline"
        >
          Sign in
        </Link>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout>
      <h1 className="m-0 t-title text-(--text-primary)">Set your password</h1>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">Choose a password for the spare parts app.</p>
      <form noValidate onSubmit={submit} className="mt-6 grid gap-5">
        {accept.isError ? <Alert bare message={accept.error.message} /> : null}
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          size="lg"
          hint="At least 8 characters."
          value={password}
          error={error}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" size="lg" loading={accept.isPending} className="w-full">
          Set password
        </Button>
      </form>
    </AuthLayout>
  );
}
