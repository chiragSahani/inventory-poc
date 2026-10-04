import { useEffect, useRef, useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { useSidebar } from "../../hooks/useSidebar";
import { BrandLogo, BrandMark } from "../Brand";
import { NavList, type NavCounts } from "../sidebar/NavList";
import { UserMenu } from "../sidebar/UserMenu";
import { IconButton } from "./IconButton";
import { Tooltip } from "./Tooltip";

interface SidebarProps {
  user: { name: string; role: Role };
  /** Count pills only where there is work to do. */
  counts?: NavCounts;
  onSignOut: () => void;
}

const PEEK_AFTER_MS = 400;
const LABEL = "Accretion Industries, go to dashboard";

// 240px with labels, 72px with icons. While collapsed, resting the mouse on the rail for 400ms opens it as an
// overlay without moving the page; leaving it or pressing Escape closes it again. Never on touch.
export function Sidebar({ user, counts = {}, onSignOut }: SidebarProps): ReactElement {
  const { collapsed, toggle, announcement } = useSidebar();
  const [peek, setPeek] = useState(false);
  const timer = useRef(0);
  const peeking = collapsed && peek;
  const compact = collapsed && !peek;

  const stop = (): void => {
    window.clearTimeout(timer.current);
    setPeek(false);
  };
  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") stop();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [peek]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const toggleButton = (
    <Tooltip label={`${toggleLabel} · [`}>
      <IconButton
        label={toggleLabel}
        icon="sidebar"
        aria-expanded={!collapsed}
        aria-controls="app-sidebar"
        onClick={() => {
          stop();
          toggle();
        }}
        className="size-8"
      />
    </Tooltip>
  );

  return (
    <div
      className={`relative z-40 hidden shrink-0 transition-[width] duration-200 ease-[cubic-bezier(0.2,0,0,1)] min-[900px]:block ${collapsed ? "w-(--sidebar-width-collapsed)" : "w-(--sidebar-width)"}`}
    >
      <aside
        id="app-sidebar"
        aria-label="Sidebar"
        onPointerEnter={(e) => {
          if (!collapsed || e.pointerType !== "mouse") return;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setPeek(true), PEEK_AFTER_MS);
        }}
        onPointerLeave={stop}
        className={`sticky top-0 flex h-dvh flex-col overflow-hidden border-r border-(--border-default) bg-(--bg-surface) transition-[width,box-shadow] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${peeking ? "w-(--sidebar-width) shadow-e2" : "w-full"}`}
      >
        <div className={compact ? "flex flex-col items-center gap-2 px-3 pt-4 pb-2" : "flex h-16 shrink-0 items-center justify-between gap-2 px-4"}>
          <Link to="/dashboard" aria-label={LABEL} className="inline-flex rounded-(--radius-md)">
            {compact ? <BrandMark className="size-8" /> : <BrandLogo className="h-auto w-[152px]" />}
          </Link>
          {toggleButton}
        </div>

        <NavList role={user.role} counts={counts} collapsed={compact} fade={announcement !== "" || peeking} />

        <div className={`shrink-0 border-t border-(--border-subtle) px-3 py-3`}>
          <UserMenu user={user} collapsed={compact} fade={announcement !== "" || peeking} onSignOut={onSignOut} />
        </div>
      </aside>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
  );
}
