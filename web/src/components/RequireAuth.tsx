import type { ReactElement, ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { homeFor, useAuth, type Role } from "../lib/auth";

function Checking(): ReactElement {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-dvh place-items-center">
      <span className="size-6 animate-spin rounded-full border-[2.5px] border-label-4 border-t-label-2" />
    </div>
  );
}

export function RequireAuth(): ReactElement {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === "checking") return <Checking />;
  if (auth.status === "signedOut") return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

// Sends a signed-in user without the role back to their own home page.
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }): ReactElement {
  const auth = useAuth();
  if (auth.status !== "signedIn") return <Navigate to="/login" replace />;
  if (!roles.includes(auth.user.role)) return <Navigate to={homeFor(auth.user.role)} replace />;
  return <>{children}</>;
}
