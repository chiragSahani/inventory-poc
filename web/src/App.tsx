import { lazy, Suspense, useEffect, type ReactElement } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { homeFor, refresh, useAuth } from "./lib/auth";
import { queryClient } from "./lib/queryClient";
import { LoginPage } from "./pages/LoginPage";
import { InvitePage } from "./pages/InvitePage";
import { ToastProvider } from "./components/Toast";
import { AppShell } from "./components/AppShell";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RequireAuth, RequireRole } from "./components/RequireAuth";

const DashboardPage = lazy(() => import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const LowStockPage = lazy(() => import("./pages/LowStockPage").then((m) => ({ default: m.LowStockPage })));
const InvoicesPage = lazy(() => import("./pages/InvoicesPage").then((m) => ({ default: m.InvoicesPage })));
const InvoiceReviewPage = lazy(() => import("./pages/InvoiceReviewPage").then((m) => ({ default: m.InvoiceReviewPage })));
const UsersPage = lazy(() => import("./pages/UsersPage").then((m) => ({ default: m.UsersPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const ScanPage = lazy(() => import("./pages/ScanPage").then((m) => ({ default: m.ScanPage })));
const RequestsPage = lazy(() => import("./pages/RequestsPage").then((m) => ({ default: m.RequestsPage })));
const PartsPage = lazy(() => import("./pages/PartsPage").then((m) => ({ default: m.PartsPage })));
const CustomersPage = lazy(() => import("./pages/CustomersPage").then((m) => ({ default: m.CustomersPage })));
const VendorsPage = lazy(() => import("./pages/VendorsPage").then((m) => ({ default: m.VendorsPage })));
const PartDetailPage = lazy(() => import("./pages/PartDetailPage").then((m) => ({ default: m.PartDetailPage })));
const PartFormPage = lazy(() => import("./pages/PartFormPage").then((m) => ({ default: m.PartFormPage })));
const PurchaseOrderFormPage = lazy(() => import("./pages/PurchaseOrderFormPage").then((m) => ({ default: m.PurchaseOrderFormPage })));
const PurchaseOrderPage = lazy(() => import("./pages/PurchaseOrderPage").then((m) => ({ default: m.PurchaseOrderPage })));
const PurchaseOrdersPage = lazy(() => import("./pages/PurchaseOrdersPage").then((m) => ({ default: m.PurchaseOrdersPage })));
const StockCountPage = lazy(() => import("./pages/StockCountPage").then((m) => ({ default: m.StockCountPage })));
const StockCountsPage = lazy(() => import("./pages/StockCountsPage").then((m) => ({ default: m.StockCountsPage })));
const VendorPage = lazy(() => import("./pages/VendorPage").then((m) => ({ default: m.VendorPage })));
const ReportPage = lazy(() => import("./pages/ReportPage").then((m) => ({ default: m.ReportPage })));
const ReportsPage = lazy(() => import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));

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
              path="/customers"
              element={
                <RequireRole roles={["admin", "manager", "store"]}>
                  <CustomersPage />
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


export function App(): ReactElement {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
