import { useEffect, type ReactElement } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { homeFor, refresh, useAuth } from "./lib/auth";
import { LoginPage } from "./pages/LoginPage";
import { EmptyPage } from "./pages/EmptyPage";
import { AppShell } from "./components/AppShell";
import { RequireAuth, RequireRole } from "./components/RequireAuth";

function Home(): ReactElement {
  const auth = useAuth();
  return <Navigate to={auth.status === "signedIn" ? homeFor(auth.user.role) : "/login"} replace />;
}

export function AppRoutes(): ReactElement {
  const auth = useAuth();

  // Silent refresh on page load: the httpOnly cookie may still hold a session.
  useEffect(() => {
    if (auth.status === "checking") void refresh();
  }, [auth.status]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route
            path="/scan"
            element={<EmptyPage title="Scan" note="Scan a part's code to issue or receive it." />}
          />
          <Route
            path="/requests"
            element={<EmptyPage title="Requests" note="No requests waiting for you." />}
          />
          <Route path="/parts" element={<EmptyPage title="Parts" note="Your parts will show up here." />} />
          <Route
            path="/low-stock"
            element={<EmptyPage title="Low stock" note="Nothing needs ordering right now." />}
          />
          <Route
            path="/users"
            element={
              <RequireRole roles={["admin"]}>
                <EmptyPage title="Users" note="People who can sign in will show up here." />
              </RequireRole>
            }
          />
          <Route path="*" element={<Home />} />
        </Route>
      </Route>
    </Routes>
  );
}

const queryClient = new QueryClient();

export function App(): ReactElement {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
