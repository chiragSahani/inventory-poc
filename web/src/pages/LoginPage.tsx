import type { ReactElement } from "react";
import { Navigate } from "react-router-dom";
import { homeFor, startSession, useAuth } from "../lib/auth";
import { AuthLayout } from "../components/AuthLayout";
import { EmailPasswordForm } from "../components/EmailPasswordForm";

// Signing in sets the session; the page then sees it and redirects, the same path as an already-signed-in visit.
export function LoginPage(): ReactElement {
  const auth = useAuth();
  if (auth.status === "signedIn") return <Navigate to={homeFor()} replace />;
  return (
    <AuthLayout>
      <EmailPasswordForm onSignedIn={startSession} />
    </AuthLayout>
  );
}
