import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { formatNumber } from "../../lib/format";
import { Card } from "./Card";
import { Icon } from "./Icon";

interface StatCardProps {
  label: string;
  value: number;
  hint: string;
  tone?: "brand" | "warning" | "danger";
  href?: string;
}

const hintTone = { brand: "text-(--text-brand)", warning: "text-(--warning-fg)", danger: "text-(--danger-fg)" } as const;

export function StatCard({ label, value, hint, tone, href }: StatCardProps): ReactElement {
  const body = (
    <>
      <p className="m-0 t-small-medium text-(--text-secondary)">{label}</p>
      <p className="m-0 mt-1 t-display text-(--text-primary)">{formatNumber(value)}</p>
      <p
        className={`m-0 mt-1 flex items-center gap-1 t-small-medium ${tone ? hintTone[tone] : "text-(--text-secondary)"}`}
      >
        {tone === "warning" || tone === "danger" ? <Icon name="alert" size={14} /> : null}
        {hint}
      </p>
    </>
  );
  if (!href) return <Card className="p-5">{body}</Card>;
  return (
    <Link
      to={href}
      className="group relative block rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-5 text-(--text-primary) no-underline shadow-e1 transition-[transform,box-shadow] duration-(--motion-fast) ease-(--ease-ui) hover:-translate-y-px hover:shadow-e2 focus-visible:-translate-y-px focus-visible:shadow-e2"
    >
      {body}
      <Icon
        name="arrowRight"
        size={18}
        className="absolute top-4 right-4 text-(--text-secondary) opacity-0 transition-opacity duration-(--motion-fast) group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </Link>
  );
}
