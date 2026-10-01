import type { ReactElement } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { signOut, useAuth, type Role } from "../lib/auth";
import { BrandGlyph } from "./BrandGlyph";

interface Item {
  to: string;
  label: string;
  icon: string;
  roles?: Role[];
}

// 24x24 stroke icons, same style as the brand glyph.
const items: Item[] = [
  {
    to: "/scan",
    label: "Scan",
    icon: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10",
  },
  { to: "/requests", label: "Requests", icon: "M9 5h10M9 12h10M9 19h10M4.5 5h.01M4.5 12h.01M4.5 19h.01" },
  { to: "/parts", label: "Parts", icon: "M12 3 4 7.5v9L12 21l8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9" },
  { to: "/low-stock", label: "Low stock", icon: "M12 4 2.5 20h19L12 4zM12 10v4M12 17h.01" },
  {
    to: "/users",
    label: "Users",
    icon: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8",
    roles: ["admin"],
  },
];

function Icon({ d }: { d: string }): ReactElement {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const sideLink = ({ isActive }: { isActive: boolean }): string =>
  `flex min-h-[44px] items-center gap-3 rounded-[10px] px-3 text-[15px] no-underline transition-colors ${isActive ? "bg-row font-semibold text-accent" : "text-label"}`;
const tabLink = ({ isActive }: { isActive: boolean }): string =>
  `flex min-h-[49px] flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium no-underline transition-colors ${isActive ? "text-accent" : "text-label-3"}`;

export function AppShell(): ReactElement {
  const auth = useAuth();
  if (auth.status !== "signedIn") return <Outlet />;
  const { user } = auth;
  const visible = items.filter((i) => !i.roles || i.roles.includes(user.role));
  const tabs = visible.filter((i) => i.to !== "/users");

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
      <nav
        aria-label="Main"
        className="hidden border-r-[0.5px] border-separator bg-grouped p-4 md:flex md:min-h-dvh md:flex-col"
      >
        <div className="mb-6 flex items-center gap-2.5 px-3 pt-2 text-[15px] font-semibold">
          <span className="grid size-8 place-items-center rounded-[8px] bg-primary text-on-primary">
            <BrandGlyph size={18} />
          </span>
          Spare Parts Store
        </div>
        {visible.map((i) => (
          <NavLink key={i.to} to={i.to} className={sideLink}>
            <Icon d={i.icon} />
            {i.label}
          </NavLink>
        ))}
        <div className="mt-auto border-t-[0.5px] border-separator px-3 pt-4">
          <p className="m-0 text-[15px] font-semibold">{user.name}</p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="min-h-[44px] cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[15px] text-accent"
          >
            Sign out
          </button>
        </div>
      </nav>
      <div className="pb-[calc(49px+env(safe-area-inset-bottom))] md:pb-0">
        <div className="flex justify-end px-4 pt-[env(safe-area-inset-top)] md:hidden">
          <button
            type="button"
            onClick={() => void signOut()}
            className="min-h-[44px] cursor-pointer border-0 bg-transparent font-[inherit] text-[17px] text-accent"
          >
            Sign out
          </button>
        </div>
        <Outlet />
      </div>
      <nav
        aria-label="Tabs"
        className="fixed inset-x-0 bottom-0 flex border-t-[0.5px] border-separator bg-row pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {tabs.map((i) => (
          <NavLink key={i.to} to={i.to} className={tabLink}>
            <Icon d={i.icon} />
            {i.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
