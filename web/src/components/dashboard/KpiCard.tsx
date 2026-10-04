import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "../ui/Icon";

interface KpiCardProps {
  label: string;
  value: string;
  icon: IconName;
  href: string;
  /** A delta pill or a plain line under the number. */
  note: ReactNode;
  /** A small chart on the right. */
  chart?: ReactNode;
}

// One number and where it is going. The whole card is a link to the page that acts on it.
export function KpiCard({ label, value, icon, href, note, chart }: KpiCardProps): ReactElement {
  return (
    <Link
      to={href}
      className="group flex min-h-36 flex-col justify-between gap-3 rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-4 text-(--text-primary) no-underline shadow-e1 transition-shadow duration-(--motion-fast) hover:shadow-e2"
    >
      <span className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-(--radius-lg) bg-(--bg-selected) text-(--text-secondary)">
          <Icon name={icon} size={20} />
        </span>
        <span className="t-subhead text-(--text-secondary)">{label}</span>
      </span>
      <span className="flex items-end justify-between gap-3">
        <span className="min-w-0">
          <span className="t-stat block truncate">{value}</span>
          <span className="mt-1 block">{note}</span>
        </span>
        {chart}
      </span>
    </Link>
  );
}
