import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Delta, DeltaTone } from "../../lib/format";
import { Icon, type IconName } from "../ui/Icon";
import { Tooltip } from "../ui/Tooltip";

interface KpiCardProps {
  label: string;
  value: string;
  icon: IconName;
  href: string;
  /** What the number counts, in a tooltip. Put the exact value here when the number is shortened. */
  info: string;
  /** Change against the last period, with what it is against ("last month"). */
  delta?: { change: Delta; against: string };
  /** A plain line instead of a delta, e.g. "2 out of stock · 5 low". */
  context?: ReactNode;
  /** A small trend, bottom right. */
  spark?: ReactNode;
}

const tones: Record<DeltaTone, string> = {
  success: "text-(--success-fg)",
  warning: "text-(--warning-fg)",
  danger: "text-(--danger-fg)",
  neutral: "text-(--text-secondary)",
};

const ARROWS = { up: "arrowUpRight", down: "arrowDownRight" } as const;

function DeltaLine({ change, against }: { change: Delta; against: string }): ReactElement {
  const arrow = change.icon ? ARROWS[change.icon] : null;
  const word = change.icon ? `${change.icon} ${change.text} on ${against}` : change.text;
  return (
    <span className="flex items-center gap-1 whitespace-nowrap t-caption">
      <span aria-hidden="true" className="flex items-center gap-1">
        <span className={`inline-flex items-center gap-0.5 font-medium ${tones[change.tone]}`}>
          {arrow ? <Icon name={arrow} size={12} /> : null}
          {change.text}
        </span>
        <span className="text-(--text-tertiary)">vs {against}</span>
      </span>
      <span className="sr-only">{word}</span>
    </span>
  );
}

// One number and where it is going. The whole card is a link to the page that acts on it.
export function KpiCard({ label, value, icon, href, info, delta, context, spark }: KpiCardProps): ReactElement {
  return (
    <Link
      to={href}
      className="group relative flex min-h-30 flex-col rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-5 text-(--text-primary) no-underline transition-shadow duration-(--motion-fast) hover:shadow-e1"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate t-small-medium text-(--text-secondary)">{label}</span>
          <Tooltip label={info} side="below" className="flex">
            <Icon name="info" size={14} className="text-(--text-tertiary)" />
          </Tooltip>
          <span className="sr-only">{info}</span>
        </span>
        <Icon name={icon} size={16} className="text-(--text-tertiary)" />
      </span>
      <span className="mt-2 block truncate t-display text-(--text-primary)">{value}</span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span className="min-w-0">
          {delta ? <DeltaLine {...delta} /> : <span className="t-caption text-(--text-secondary)">{context}</span>}
        </span>
        {spark ? <span className="hidden min-[1440px]:block">{spark}</span> : null}
      </span>
    </Link>
  );
}
