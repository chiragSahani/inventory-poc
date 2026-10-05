import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Tooltip } from "../ui/Tooltip";

interface UserMenuProps {
  user: { name: string; role: Role };
  collapsed: boolean;
  fade?: boolean;
  onSignOut: () => void;
}

const ROLE_LABEL: Record<Role, string> = {
  admin: "Owner",
  manager: "Manager",
  store: "Storekeeper",
  mechanic: "Customer",
  supplier: "Supplier",
};

const SHORTCUTS: { keys: string; does: string }[] = [
  { keys: "[", does: "Collapse or expand the sidebar" },
  { keys: "Ctrl or ⌘ + B", does: "Collapse or expand the sidebar" },
  { keys: "Ctrl or ⌘ + K", does: "Search parts, requests, pages and actions" },
  { keys: "/", does: "Search, on pages that have it" },
  { keys: "Esc", does: "Close a menu, tooltip or dialog" },
];

interface Spot {
  left: number;
  bottom: number;
  width: number;
}

const itemClass =
  "flex min-h-(--control-md) w-full items-center gap-3 rounded-(--radius-md) border-0 bg-transparent px-3 text-left font-[inherit] t-callout hover:bg-(--bg-hover) focus-visible:bg-(--bg-hover)";

// The whole user block is one button. The list opens above it, or to the right of the avatar when collapsed.
export function UserMenu({ user, collapsed, fade = false, onSignOut }: UserMenuProps): ReactElement {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [shortcuts, setShortcuts] = useState(false);
  const open = spot !== null;

  const close = (refocus: boolean): void => {
    setSpot(null);
    if (refocus) trigger.current?.focus();
  };
  const show = (): void => {
    const box = trigger.current?.getBoundingClientRect();
    if (!box) return;
    setSpot(
      collapsed
        ? { left: box.right + 8, bottom: window.innerHeight - box.bottom, width: 0 }
        : { left: box.left, bottom: window.innerHeight - box.top + 4, width: box.width },
    );
  };

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
    const away = (e: Event): void => {
      if (e.target instanceof Node && !list.current?.contains(e.target) && !trigger.current?.contains(e.target)) setSpot(null);
    };
    const leave = (): void => setSpot(null);
    document.addEventListener("pointerdown", away);
    window.addEventListener("resize", leave);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("resize", leave);
    };
  }, [open]);

  const move = (e: KeyboardEvent<HTMLUListElement>): void => {
    const nodes = [...(list.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    const go = (i: number): void => nodes[(i + nodes.length) % nodes.length]?.focus();
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(-1);
    else if (e.key === "Escape") close(true);
    else if (e.key === "Tab") close(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  };

  const role = ROLE_LABEL[user.role];
  const button = (
    <button
      ref={trigger}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      aria-label={`${user.name}, ${role}. Account menu`}
      onClick={() => (open ? close(false) : show())}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" && !open) {
          e.preventDefault();
          show();
        }
      }}
      className={`flex items-center gap-3 rounded-(--radius-md) border-0 bg-transparent text-left font-[inherit] hover:bg-(--bg-hover) ${collapsed ? "mx-auto size-10 justify-center" : "min-h-11 w-full px-2.5"}`}
    >
      <Avatar name={user.name} small />
      {collapsed ? null : (
        <>
          <span className={`${fade ? "fade-in " : ""}min-w-0 flex-1`}>
            <span title={user.name} className="block truncate text-[13px] leading-5 font-medium text-(--text-primary)">
              {user.name}
            </span>
            <span className="block t-footnote text-(--text-tertiary)">{role}</span>
          </span>
          <Icon name="more" size={18} className="text-(--text-secondary)" />
        </>
      )}
    </button>
  );

  return (
    <>
      <Tooltip label={`${user.name} · ${role}`} enabled={collapsed && !open}>
        {button}
      </Tooltip>
      {open
        ? createPortal(
            <ul
              ref={list}
              id={id}
              role="menu"
              aria-label="Account"
              onKeyDown={move}
              style={{ left: spot.left, bottom: spot.bottom, minWidth: Math.max(spot.width, 208) }}
              className="fixed z-[70] m-0 list-none rounded-(--radius-lg) border border-(--border-subtle) bg-(--bg-surface) p-1 shadow-e2"
            >
              <li role="none">
                <Link to="/settings/profile" role="menuitem" tabIndex={-1} className={`${itemClass} text-(--text-primary) no-underline`} onClick={() => close(false)}>
                  <Icon name="userCircle" size={18} />
                  Profile & settings
                </Link>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`${itemClass} text-(--text-primary)`}
                  onClick={() => {
                    close(false);
                    setShortcuts(true);
                  }}
                >
                  <Icon name="keyboard" size={18} />
                  Keyboard shortcuts
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`${itemClass} text-(--danger-fg)`}
                  onClick={() => {
                    close(false);
                    onSignOut();
                  }}
                >
                  <Icon name="signOut" size={18} />
                  Sign out
                </button>
              </li>
            </ul>,
            document.body,
          )
        : null}
      <Dialog open={shortcuts} onClose={() => setShortcuts(false)} title="Keyboard shortcuts">
        <dl className="m-0 mt-4 grid gap-3">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between gap-4">
              <dt className="t-callout text-(--text-secondary)">{s.does}</dt>
              <dd className="t-mono t-footnote m-0 rounded-(--radius-sm) bg-(--bg-muted) px-2 py-1 whitespace-nowrap text-(--text-primary)">{s.keys}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={() => setShortcuts(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    </>
  );
}
