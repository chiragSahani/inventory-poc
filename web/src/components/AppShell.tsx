import { Suspense, useEffect, useState, type ReactElement } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { signOut, useAuth } from "../lib/auth";
import { summaryOptions } from "../lib/dashboard";
import { invoicesOptions } from "../lib/invoices";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { OfflineBanner } from "./OfflineBanner";
import { PageReady, RouteFocus } from "./RouteFocus";
import { Avatar } from "./ui/Avatar";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Icon, type IconName } from "./ui/Icon";
import { Sidebar } from "./ui/Sidebar";
import { Skeleton } from "./ui/Skeleton";
import { NavDrawer } from "./sidebar/NavDrawer";
import { CommandPalette } from "./topbar/CommandPalette";
import { TopBar } from "./topbar/TopBar";

const tabs: { to: string; label: string; icon: IconName; manage?: boolean }[] = [
  { to: "/scan", label: "Scan", icon: "scan" },
  { to: "/requests", label: "Requests", icon: "requests", manage: true },
  { to: "/parts", label: "Parts", icon: "parts" },
];

const tabClass = ({ isActive }: { isActive: boolean }): string =>
  `flex min-h-(--control-lg) flex-1 flex-col items-center justify-center gap-0.5 t-caption font-medium no-underline ${isActive ? "text-(--text-brand)" : "text-(--text-secondary)"}`;

function PageLoading(): ReactElement {
  return (
    <main id="main" tabIndex={-1} aria-busy="true" className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="mt-6 h-40 w-full" />
    </main>
  );
}

export function AppShell(): ReactElement {
  const auth = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const { pathname } = useLocation();
  const [readyPath, setReadyPath] = useState(pathname);
  const manages = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");
  const summary = useQuery({ ...summaryOptions(), enabled: manages });
  const toReview = useQuery({ ...invoicesOptions({ tab: "to-review", q: "", supplier: "", period: "" }), enabled: manages, refetchInterval: 60_000 });

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (auth.status !== "signedIn") return <Outlet />;
  const { user } = auth;
  const waiting = summary.data?.pendingRequests ?? 0;
  const invoices = toReview.data?.totals?.["to-review"];
  const counts = { requests: summary.data?.pendingRequests, lowStock: summary.data?.lowStock, invoices };

  return (
    <div className="min-h-dvh min-[900px]:flex">
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:rounded-(--radius-lg) focus-visible:bg-(--bg-surface) focus-visible:px-4 focus-visible:py-3 focus-visible:t-body focus-visible:font-semibold focus-visible:text-(--text-primary) focus-visible:shadow-e2"
      >
        Skip to main content
      </a>
      <RouteFocus pathname={readyPath} />
      <Sidebar user={user} counts={counts} onSignOut={() => void signOut()} />
      <NavDrawer open={menuOpen} onClose={() => setMenuOpen(false)} user={user} counts={counts} onSignOut={() => void signOut()} />
      <div className="min-w-0 flex-1 pb-[calc(var(--control-lg)+env(safe-area-inset-bottom))] min-[900px]:pb-0">
        <TopBar
          role={user.role}
          counts={{
            requests: summary.data?.pendingRequests ?? 0,
            lowStock: summary.data?.lowStock ?? 0,
            outOfStock: summary.data?.outOfStock ?? 0,
            invoices: invoices ?? 0,
          }}
          menuOpen={menuOpen}
          onOpenMenu={() => setMenuOpen(true)}
          onSearch={() => setSearching(true)}
          onScan={pathname === "/scan"}
        />
        <OfflineBanner />
        <AppErrorBoundary key={pathname}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
            <PageReady pathname={pathname} onReady={setReadyPath} />
          </Suspense>
        </AppErrorBoundary>
      </div>
      <nav
        aria-label="Tabs"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-(--border-subtle) bg-(--bg-surface) pb-[env(safe-area-inset-bottom)] min-[900px]:hidden"
      >
        {tabs.filter((t) => !t.manage || manages).map((t) => (
          <NavLink key={t.to} to={t.to} className={tabClass}>
            <span className="relative">
              <Icon name={t.icon} />
              {t.to === "/requests" && waiting > 0 ? (
                <span className="absolute -top-1 -right-3 rounded-full bg-(--action-primary) px-1.5 t-caption font-semibold tabular text-(--text-inverse)">
                  <span aria-hidden="true">{waiting}</span>
                  <span className="sr-only">{waiting} waiting</span>
                </span>
              ) : null}
            </span>
            {t.label}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          className="flex min-h-(--control-lg) flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent font-[inherit] t-caption font-medium text-(--text-secondary)"
        >
          <Icon name="account" />
          Account
        </button>
      </nav>
      <CommandPalette open={searching} onClose={() => setSearching(false)} role={user.role} />
      <Dialog open={accountOpen} onClose={() => setAccountOpen(false)} title="Account">
        <div className="mt-4 flex items-center gap-3">
          <Avatar name={user.name} />
          <div>
            <p className="m-0 t-body-medium text-(--text-primary)">{user.name}</p>
            <p className="m-0 t-caption text-(--text-secondary) capitalize">{user.role}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setAccountOpen(false)}>
            Close
          </Button>
          <Button variant="destructive" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
