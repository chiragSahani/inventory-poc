import type { ReactElement } from "react";
import { NavLink } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { BrandLogo } from "../Brand";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  roles?: Role[];
}

export const navItems: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: "dashboard", roles: ["admin", "manager"] },
  { to: "/scan", label: "Scan", icon: "scan" },
  { to: "/requests", label: "Requests", icon: "requests", roles: ["admin", "manager"] },
  { to: "/parts", label: "Parts", icon: "parts" },
  { to: "/low-stock", label: "Low stock", icon: "lowStock", roles: ["admin", "manager", "store"] },
  { to: "/invoices", label: "Invoices", icon: "invoices", roles: ["admin", "manager"] },
  { to: "/users", label: "Users", icon: "users", roles: ["admin"] },
];

interface SidebarProps {
  user: { name: string; role: Role };
  /** Count pills only where there is work to do. */
  counts?: { requests?: number; lowStock?: number };
  onSignOut: () => void;
}

const link = ({ isActive }: { isActive: boolean }): string =>
  `flex min-h-(--control-md) items-center gap-3 rounded-(--radius-lg) px-3 t-body no-underline transition-colors duration-(--motion-fast) ease-(--ease-ui) ${isActive ? "bg-(--bg-surface) font-semibold text-(--text-brand) shadow-e1" : "text-(--text-primary) hover:bg-(--bg-hover)"}`;

function Pill({ count, tone }: { count: number; tone: "red" | "amber" }): ReactElement {
  const style = tone === "red" ? "bg-(--action-primary) text-(--text-inverse)" : "bg-(--warning-bg) text-(--warning-fg)";
  return (
    <span className={`ml-auto rounded-full px-2 t-footnote font-semibold tabular ${style}`}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{count} waiting</span>
    </span>
  );
}

const roleLabel = (role: string): string => role.charAt(0).toUpperCase() + role.slice(1);

export function Sidebar({ user, counts = {}, onSignOut }: SidebarProps): ReactElement {
  const pills: Record<string, ReactElement | null> = {
    "/requests": counts.requests ? <Pill count={counts.requests} tone="red" /> : null,
    "/low-stock": counts.lowStock ? <Pill count={counts.lowStock} tone="amber" /> : null,
  };
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-dvh w-(--sidebar-width) shrink-0 flex-col border-r border-(--border-subtle) bg-(--bg-sunken) p-4 min-[900px]:flex"
    >
      <div className="px-3 pt-2 pb-6">
        <BrandLogo className="h-auto w-44" />
      </div>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {navItems
          .filter((i) => !i.roles || i.roles.includes(user.role))
          .map((i) => (
            <li key={i.to}>
              <NavLink to={i.to} className={link}>
                <Icon name={i.icon} />
                {i.label}
                {pills[i.to]}
              </NavLink>
            </li>
          ))}
      </ul>
      <div
        role="group"
        aria-label={`Signed in as ${user.name}, ${roleLabel(user.role)}`}
        className="mt-auto flex items-center gap-3 border-t border-(--border-subtle) px-3 pt-4"
      >
        <Avatar name={user.name} />
        <div className="min-w-0 flex-1">
          <p title={user.name} className="m-0 line-clamp-2 break-words t-callout font-semibold text-(--text-primary)">
            {user.name}
          </p>
          <p className="m-0 t-footnote text-(--text-secondary) capitalize">{user.role}</p>
        </div>
        <IconButton label="Sign out" icon="signOut" onClick={onSignOut} />
      </div>
    </nav>
  );
}
