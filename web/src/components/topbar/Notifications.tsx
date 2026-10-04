import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import type { Role } from "../../lib/auth";
import { canManage } from "../../lib/parts";
import { Icon, type IconName } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";

export interface NotificationCounts {
  requests: number;
  lowStock: number;
  outOfStock: number;
  invoices: number;
}

interface Item {
  to: string;
  icon: IconName;
  text: string;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

// What needs someone today, worked out from the live counts. Linked, so each one is a way in to the work.
export function notificationItems(counts: NotificationCounts, role: Role): Item[] {
  const items: Item[] = [];
  if (canManage(role) && counts.requests > 0) items.push({ to: "/requests", icon: "requests", text: `${plural(counts.requests, "request is", "requests are")} waiting for approval` });
  if (counts.outOfStock > 0) items.push({ to: "/low-stock", icon: "lowStock", text: `${plural(counts.outOfStock, "part is", "parts are")} out of stock` });
  const low = counts.lowStock - counts.outOfStock;
  if (low > 0) items.push({ to: "/low-stock", icon: "lowStock", text: `${plural(low, "part is", "parts are")} low` });
  if (canManage(role) && counts.invoices > 0) items.push({ to: "/invoices", icon: "invoices", text: `${plural(counts.invoices, "invoice", "invoices")} to review` });
  return items;
}

export function Notifications({ counts, role }: { counts: NotificationCounts; role: Role }): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const items = notificationItems(counts, role);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event): void => {
      if (e.target instanceof Node && !wrap.current?.contains(e.target)) setOpen(false);
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      setOpen(false);
      wrap.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      <IconButton
        label={items.length > 0 ? `Notifications, ${items.length} new` : "Notifications"}
        icon="bell"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
      />
      {items.length > 0 ? <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 size-2 rounded-full bg-(--action-primary) ring-2 ring-(--bg-surface)" /> : null}
      {open ? (
        <section id={id} aria-label="Notifications" className="absolute top-full right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-2 shadow-e2">
          <h2 className="m-0 px-2 pt-1 pb-2 t-panel">Notifications</h2>
          {items.length === 0 ? (
            <p className="m-0 px-2 pb-3 t-callout text-(--text-secondary)">You're all caught up.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {items.map((n) => (
                <li key={n.text}>
                  <Link to={n.to} onClick={() => setOpen(false)} className="flex min-h-(--control-md) items-center gap-3 rounded-(--radius-md) px-2 py-1 t-callout text-(--text-primary) no-underline hover:bg-(--bg-hover)">
                    <Icon name={n.icon} size={18} className="text-(--text-secondary)" />
                    {n.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
