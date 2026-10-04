import type { ReactElement } from "react";

interface Row {
  name?: string | number;
  value?: number | string;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Row[];
  format: (n: number) => string;
}

export function ChartTooltip({ active, label, payload, format }: ChartTooltipProps): ReactElement | null {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-(--radius-lg) border border-(--border-subtle) bg-(--bg-surface) px-3 py-2 shadow-e2">
      {label === undefined ? null : <p className="m-0 t-subhead text-(--text-primary)">{label}</p>}
      <ul className="m-0 mt-1 list-none p-0">
        {payload.map((r) => (
          <li key={String(r.name)} className="flex items-center gap-2 t-footnote text-(--text-secondary)">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: r.color }} />
            {r.name}
            <span className="ml-auto pl-3 font-medium tabular text-(--text-primary)">{format(Number(r.value))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
