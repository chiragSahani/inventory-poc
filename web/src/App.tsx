import { lazy, Suspense, useEffect, type ReactElement } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { homeFor, refresh, useAuth } from "./lib/auth";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LowStockPage } from "./pages/LowStockPage";
import { InvoicesPage } from "./pages/InvoicesPage";
import { InvoiceReviewPage } from "./pages/InvoiceReviewPage";
import { InvitePage } from "./pages/InvitePage";
import { UsersPage } from "./pages/UsersPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ScanPage } from "./pages/ScanPage";
import { RequestsPage } from "./pages/RequestsPage";
import { PartsPage } from "./pages/PartsPage";
import { VendorsPage } from "./pages/VendorsPage";
import { PartDetailPage } from "./pages/PartDetailPage";
import { PartFormPage } from "./pages/PartFormPage";
import { PurchaseOrderFormPage } from "./pages/PurchaseOrderFormPage";
import { PurchaseOrderPage } from "./pages/PurchaseOrderPage";
import { PurchaseOrdersPage } from "./pages/PurchaseOrdersPage";
import { StockCountPage } from "./pages/StockCountPage";
import { StockCountsPage } from "./pages/StockCountsPage";
import { VendorPage } from "./pages/VendorPage";
import { ToastProvider } from "./components/Toast";
import { AppShell } from "./components/AppShell";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ReportPage } from "./pages/ReportPage";
import { ReportsPage } from "./pages/ReportsPage";
import { RequireAuth, RequireRole } from "./components/RequireAuth";

function Home(): ReactElement {
  const auth = useAuth();
  return <Navigate to={auth.status === "signedIn" ? homeFor() : "/login"} replace />;
}

export function AppRoutes(): ReactElement {
  const auth = useAuth();

  // Silent refresh on page load: the httpOnly cookie may still hold a session.
  useEffect(() => {
    if (auth.status === "checking") void refresh();
  }, [auth.status]);

  return (
    <ToastProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route
              path="/dashboard"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <DashboardPage />
                </RequireRole>
              }
            />
            <Route
              path="/invoices"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <InvoicesPage />
                </RequireRole>
              }
            />
            <Route
              path="/invoices/:id"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <InvoiceReviewPage />
                </RequireRole>
              }
            />
            <Route
              path="/reports"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <ReportsPage />
                </RequireRole>
              }
            />
            <Route
              path="/reports/:id"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <ReportPage />
                </RequireRole>
              }
            />
            <Route path="/scan" element={<ScanPage />} />
            <Route
              path="/requests"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <RequestsPage />
                </RequireRole>
              }
            />
            <Route path="/settings/profile" element={<ProfilePage />} />
            <Route path="/parts" element={<PartsPage />} />
            <Route
              path="/parts/new"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <PartFormPage mode="add" />
                </RequireRole>
              }
            />
            <Route
              path="/parts/:sku/edit"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <PartFormPage mode="edit" />
                </RequireRole>
              }
            />
            <Route path="/parts/:sku" element={<PartDetailPage />} />
            <Route
              path="/purchase-orders"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <PurchaseOrdersPage />
                </RequireRole>
              }
            />
            <Route
              path="/purchase-orders/new"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <PurchaseOrderFormPage mode="add" />
                </RequireRole>
              }
            />
            <Route
              path="/purchase-orders/:id/edit"
              element={
                <RequireRole roles={["admin", "manager"]}>
                  <PurchaseOrderFormPage mode="edit" />
                </RequireRole>
              }
            />
            <Route
              path="/purchase-orders/:id"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <PurchaseOrderPage />
                </RequireRole>
              }
            />
            <Route
              path="/stock-counts"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <StockCountsPage />
                </RequireRole>
              }
            />
            <Route
              path="/stock-counts/:id"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <StockCountPage />
                </RequireRole>
              }
            />
            <Route
              path="/vendors/:id"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <VendorPage />
                </RequireRole>
              }
            />
            <Route
              path="/vendors"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <VendorsPage />
                </RequireRole>
              }
            />
            <Route
              path="/low-stock"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <LowStockPage />
                </RequireRole>
              }
            />
            <Route
              path="/users"
              element={
                <RequireRole roles={["admin"]}>
                  <UsersPage />
                </RequireRole>
              }
            />
            {import.meta.env.DEV ? (
              <Route
                path="/dev/charts"
                element={
                  <Suspense fallback={null}>
                    <DevChartsPage />
                  </Suspense>
                }
              />
            ) : null}
            <Route path="/" element={<Home />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </ToastProvider>
  );
}


const DevChartsPage = lazy(() => import("./pages/DevChartsPage").then((m) => ({ default: m.DevChartsPage })));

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
