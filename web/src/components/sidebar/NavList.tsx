import type { ReactElement } from "react";
import { NavLink } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { Icon, type IconName } from "../ui/Icon";
import { Tooltip } from "../ui/Tooltip";

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  roles?: Role[];
  /** What the count means, read out after the label: "6 waiting". */
  countWord?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  { label: "Overview", items: [{ to: "/dashboard", label: "Dashboard", icon: "dashboard", roles: ["admin", "manager"] }] },
  {
    label: "Operations",
    items: [
      { to: "/scan", label: "Scan", icon: "scan" },
      { to: "/requests", label: "Requests", icon: "requests", roles: ["admin", "manager"], countWord: "waiting" },
    ],
  },
  {
    label: "Inventory",
    items: [
      { to: "/parts", label: "Parts", icon: "parts" },
      { to: "/stock-counts", label: "Stock count", icon: "count", roles: ["admin", "manager", "store"] },
      { to: "/low-stock", label: "Low stock", icon: "lowStock", roles: ["admin", "manager", "store"], countWord: "low" },
    ],
  },
  { label: "Sales", items: [{ to: "/customers", label: "Customers", icon: "customers", roles: ["admin", "manager", "store"] }] },
  {
    label: "Purchasing",
    items: [
      { to: "/purchase-orders", label: "Purchase orders", icon: "orders", roles: ["admin", "manager", "store"] },
      { to: "/vendors", label: "Vendors", icon: "vendors", roles: ["admin", "manager", "store"] },
      { to: "/invoices", label: "Invoices", icon: "invoices", roles: ["admin", "manager"], countWord: "to review" },
    ],
  },
  { label: "Insight", items: [{ to: "/reports", label: "Reports", icon: "chart", roles: ["admin", "manager"] }] },
  { label: "Admin", items: [{ to: "/users", label: "Users", icon: "users", roles: ["admin"] }] },
];

export interface NavCounts {
  requests?: number;
  lowStock?: number;
  invoices?: number;
}

interface NavListProps {
  role: Role;
  counts: NavCounts;
  /** Icons and a tooltip only; the labels stay in the page for screen readers. */
  collapsed: boolean;
  /** Labels fade in, for the moment the rail opens. */
  fade?: boolean;
  /** 44px items for the phone drawer, 36px (40px collapsed) on desktop. */
  touch?: boolean;
  onNavigate?: () => void;
}

function countFor(to: string, counts: NavCounts): number {
  if (to === "/requests") return counts.requests ?? 0;
  if (to === "/low-stock") return counts.lowStock ?? 0;
  if (to === "/invoices") return counts.invoices ?? 0;
  return 0;
}

function Badge({ count, tone, collapsed }: { count: number; tone: "red" | "amber"; collapsed: boolean }): ReactElement {
  const color = tone === "red" ? "bg-(--bg-selected) text-(--text-brand)" : "bg-(--warning-bg) text-(--warning-fg)";
  const shape = collapsed ? "absolute -top-1.5 -right-2 h-4 min-w-4 px-1" : "ml-auto h-5 px-2";
  return (
    <span aria-hidden="true" className={`inline-flex items-center justify-center rounded-full t-caption font-medium tabular ${shape} ${color}`}>
      {collapsed && count > 99 ? "99+" : count}
    </span>
  );
}

function Item({ item, count, collapsed, touch, fade, onNavigate }: { item: NavItem; count: number; collapsed: boolean; touch: boolean; fade: boolean; onNavigate?: () => void }): ReactElement {
  const word = item.countWord ?? "";
  const tone = item.to === "/low-stock" ? "amber" : "red";
  const tip = count > 0 ? `${item.label} · ${count} ${word}` : item.label;
  const size = collapsed ? "mx-auto size-10 justify-center" : `${touch ? "min-h-11" : "min-h-9"} gap-2.5 px-2.5`;
  return (
    <li>
      <Tooltip label={tip} enabled={collapsed}>
        <NavLink
          to={item.to}
          aria-label={count > 0 ? `${item.label}, ${count} ${word}` : undefined}
          onClick={onNavigate}
          className={({ isActive }) =>
            `relative flex items-center rounded-(--radius-md) t-body font-medium no-underline transition-colors duration-(--motion-fast) ease-(--ease-ui) ${size} ${
              isActive
                ? "bg-(--bg-subtle) font-semibold text-(--text-primary) before:absolute before:top-1/2 before:left-0 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-sm before:bg-(--action-primary)"
                : "text-(--text-secondary) hover:bg-(--bg-hover) hover:text-(--text-primary)"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span className={`relative inline-flex ${isActive ? "text-(--text-brand)" : ""}`}>
                <Icon name={item.icon} size={20} filled={isActive} />
                {collapsed && count > 0 ? <Badge count={count} tone={tone} collapsed /> : null}
              </span>
              <span className={collapsed ? "sr-only" : `${fade ? "fade-in " : ""}min-w-0 flex-1 truncate`}>{item.label}</span>
              {!collapsed && count > 0 ? <Badge count={count} tone={tone} collapsed={false} /> : null}

            </>
          )}
        </NavLink>
      </Tooltip>
    </li>
  );
}

// Groups with no item for this role are not drawn at all: hidden, never disabled.
export function NavList({ role, counts, collapsed, touch = false, fade = false, onNavigate }: NavListProps): ReactElement {
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(role)) }))
    .filter((g) => g.items.length > 0);
  return (
    <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      {groups.map((g, index) => {
        const id = `nav-group-${g.label}`;
        return (
          <div key={g.label}>
            {collapsed && index > 0 ? <div aria-hidden="true" className="my-3 border-t border-(--border-default)" /> : null}
            <p id={id} className={collapsed ? "sr-only" : "t-overline mt-4 mb-1.5 px-2.5 text-(--text-tertiary)"}>
              {g.label}
            </p>
            <ul aria-labelledby={id} className="m-0 flex list-none flex-col gap-0.5 p-0">
              {g.items.map((i) => (
                <Item key={i.to} item={i} count={countFor(i.to, counts)} collapsed={collapsed} touch={touch} fade={fade} onNavigate={onNavigate} />
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
