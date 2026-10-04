import { useEffect, useRef, type ReactElement } from "react";
import { Link, useLocation } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { BrandLogo } from "../Brand";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { NavList, type NavCounts } from "./NavList";

interface NavDrawerProps {
  open: boolean;
  onClose: () => void;
  user: { name: string; role: Role };
  counts: NavCounts;
  onSignOut: () => void;
}

// The phone menu: the same nav in a 280px drawer on the left. A native <dialog> gives the scrim, the focus trap,
// Escape, and puts focus back on the menu button when it closes. It also closes after you pick a page.
export function NavDrawer({ open, onClose, user, counts, onSignOut }: NavDrawerProps): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const desktop = useMediaQuery("(min-width: 900px)");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(onClose, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (desktop) onClose();
  }, [desktop]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 mr-auto h-dvh max-h-none w-70 max-w-[85vw] border-0 bg-(--bg-surface) p-0 text-(--text-primary) shadow-e2 backdrop:bg-(--bg-inverse)/40"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-4">
          <Link to="/dashboard" aria-label="Accretion Industries, go to dashboard" className="inline-flex rounded-(--radius-md)">
            <BrandLogo className="h-auto w-[152px]" />
          </Link>
          <IconButton label="Close menu" icon="close" onClick={onClose} />
        </div>
        <NavList role={user.role} counts={counts} collapsed={false} touch onNavigate={onClose} />
        <div className="flex shrink-0 items-center gap-3 border-t border-(--border-subtle) p-3">
          <Avatar name={user.name} small />
          <div className="min-w-0 flex-1">
            <p title={user.name} className="m-0 truncate text-[13px] leading-5 font-medium">
              {user.name}
            </p>
            <p className="m-0 t-footnote text-(--text-tertiary) capitalize">{user.role}</p>
          </div>
          <Button variant="secondary" size="sm" icon="signOut" onClick={onSignOut}>
            Sign out
          </Button>
        </div>
      </div>
    </dialog>
  );
}
