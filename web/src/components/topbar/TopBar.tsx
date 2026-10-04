import type { ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { canManage } from "../../lib/parts";
import { BrandLogo } from "../Brand";
import { ActionMenu, type MenuItem } from "../ui/ActionMenu";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { Notifications, type NotificationCounts } from "./Notifications";

interface TopBarProps {
  role: Role;
  counts: NotificationCounts;
  menuOpen: boolean;
  onOpenMenu: () => void;
  onSearch: () => void;
  /** On the Scan page the Scan shortcut is the page itself. */
  onScan: boolean;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function TopBar({ role, counts, menuOpen, onOpenMenu, onSearch, onScan }: TopBarProps): ReactElement {
  const navigate = useNavigate();
  const manage = canManage(role);
  const items: MenuItem[] = [
    ...(manage ? [{ label: "Part", icon: "plus" as const, onSelect: () => navigate("/parts?add=1") }] : []),
    { label: "Scan a part", icon: "scan", onSelect: () => navigate("/scan") },
    ...(manage ? [{ label: "Invoice", icon: "upload" as const, onSelect: () => navigate("/invoices?upload=1") }] : []),
  ];
  return (
    <header className={`sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-(--border-subtle) bg-(--bg-surface) px-2 pt-[env(safe-area-inset-top)] min-[900px]:gap-3 min-[900px]:px-6 ${onScan ? "max-[899px]:hidden" : ""}`}>
      {onScan ? null : (
        <>
          <IconButton label="Open menu" icon="menu" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={onOpenMenu} className="min-[900px]:hidden" />
          <Link to="/dashboard" aria-label="Accretion Industries, go to dashboard" className="inline-flex rounded-(--radius-md) min-[900px]:hidden">
            <BrandLogo className="h-6 w-auto" />
          </Link>
        </>
      )}
      <button
        type="button"
        onClick={onSearch}
        aria-haspopup="dialog"
        className="ml-auto flex min-h-(--control-md) items-center gap-2 rounded-(--radius-lg) border border-(--border-default) bg-(--bg-canvas) px-3 text-left font-[inherit] t-callout text-(--text-secondary) hover:bg-(--bg-hover) max-[899px]:size-11 max-[899px]:justify-center max-[899px]:border-0 max-[899px]:bg-transparent max-[899px]:px-0 min-[900px]:ml-0 min-[900px]:w-full min-[900px]:max-w-lg"
      >
        <Icon name="search" size={18} />
        <span className="hidden flex-1 truncate min-[900px]:inline">Search parts, requests, pages…</span>
        <span className="sr-only min-[900px]:hidden">Search</span>
        <kbd className="t-footnote hidden rounded-(--radius-sm) border border-(--border-default) bg-(--bg-surface) px-1.5 py-0.5 text-(--text-secondary) min-[900px]:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <div className="flex items-center gap-1 min-[900px]:ml-auto min-[900px]:gap-2">
        {onScan ? null : (
          <Link
            to="/scan"
            className="inline-flex min-h-(--control-md) items-center gap-2 rounded-(--radius-lg) border border-(--border-strong) px-3 t-callout font-semibold text-(--text-primary) no-underline hover:bg-(--bg-hover) max-[899px]:hidden"
          >
            <Icon name="scan" size={18} />
            Scan
          </Link>
        )}
        <Notifications counts={counts} role={role} />
        <span className="max-[899px]:hidden">
          <ActionMenu label="New" button={{ text: "New", icon: "plus" }} items={items} />
        </span>
      </div>
    </header>
  );
}
