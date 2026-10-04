import { useState, type ReactElement } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { signOut, useAuth } from "../lib/auth";
import { summaryOptions } from "../lib/dashboard";
import { BrandLogo } from "./Brand";
import { RouteFocus } from "./RouteFocus";
import { Avatar } from "./ui/Avatar";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Icon, type IconName } from "./ui/Icon";
import { IconButton } from "./ui/IconButton";
import { Sidebar } from "./ui/Sidebar";
import { NavDrawer } from "./sidebar/NavDrawer";

const tabs: { to: string; label: string; icon: IconName; manage?: boolean }[] = [
  { to: "/scan", label: "Scan", icon: "scan" },
  { to: "/requests", label: "Requests", icon: "requests", manage: true },
  { to: "/parts", label: "Parts", icon: "parts" },
];

const tabClass = ({ isActive }: { isActive: boolean }): string =>
  `flex min-h-(--control-lg) flex-1 flex-col items-center justify-center gap-0.5 t-footnote font-medium no-underline ${isActive ? "text-(--text-brand)" : "text-(--text-secondary)"}`;

export function AppShell(): ReactElement {
  const auth = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const manages = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");
  const summary = useQuery({ ...summaryOptions(), enabled: manages });
  if (auth.status !== "signedIn") return <Outlet />;
  const { user } = auth;
  const waiting = summary.data?.pendingRequests ?? 0;
  const counts = { requests: summary.data?.pendingRequests, lowStock: summary.data?.lowStock };

  return (
    <div className="min-h-dvh min-[900px]:flex">
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:rounded-(--radius-lg) focus-visible:bg-(--bg-surface) focus-visible:px-4 focus-visible:py-3 focus-visible:t-callout focus-visible:font-semibold focus-visible:text-(--text-primary) focus-visible:shadow-e2"
      >
        Skip to main content
      </a>
      <RouteFocus />
      <Sidebar user={user} counts={counts} onSignOut={() => void signOut()} />
      <NavDrawer open={menuOpen} onClose={() => setMenuOpen(false)} user={user} counts={counts} onSignOut={() => void signOut()} />
      <div className="min-w-0 flex-1 pb-[calc(var(--control-lg)+env(safe-area-inset-bottom))] min-[900px]:pb-0">
        {pathname === "/scan" ? null : (
          <div className="flex items-center gap-1 px-2 pt-[env(safe-area-inset-top)] min-[900px]:hidden">
            <IconButton
              label="Open menu"
              icon="menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            />
            <BrandLogo className="my-3 h-7 w-auto" />
          </div>
        )}
        <Outlet />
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
                <span className="absolute -top-1 -right-3 rounded-full bg-(--action-primary) px-1.5 t-footnote font-semibold tabular text-(--text-inverse)">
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
          className="flex min-h-(--control-lg) flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent font-[inherit] t-footnote font-medium text-(--text-secondary)"
        >
          <Icon name="account" />
          Account
        </button>
      </nav>
      <Dialog open={accountOpen} onClose={() => setAccountOpen(false)} title="Account">
        <div className="mt-4 flex items-center gap-3">
          <Avatar name={user.name} />
          <div>
            <p className="m-0 t-callout font-semibold text-(--text-primary)">{user.name}</p>
            <p className="m-0 t-footnote text-(--text-secondary) capitalize">{user.role}</p>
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
