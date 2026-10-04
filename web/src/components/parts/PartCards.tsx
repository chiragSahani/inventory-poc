import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { formatNumber } from "../../lib/format";
import { reorderAt, type Part } from "../../lib/parts";
import { Icon } from "../ui/Icon";
import { StockBadge } from "../ui/StockBadge";
import { LabelStatus } from "./columns";

// One card per part on a phone: name and part number, code and rack, the number with its badge, a chevron to the detail page.
export function PartCards({ parts }: { parts: Part[] }): ReactElement {
  return (
    <ul aria-label="Parts" className="m-0 list-none divide-y divide-(--border-subtle) p-0">
      {parts.map((p) => (
        <li key={p.sku}>
          <Link
            to={`/parts/${encodeURIComponent(p.sku)}`}
            className="flex min-h-(--row-min) items-center gap-3 px-4 py-3 text-(--text-primary) no-underline"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate t-callout font-semibold">{p.name}</span>
              {p.partNo ? <span className="block truncate t-footnote t-mono text-(--text-secondary)">{p.partNo}</span> : null}
              <span className="mt-1 block t-footnote t-mono text-(--text-secondary)">
                {p.sku}
                {p.rack ? ` · ${p.rack}` : ""}
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <StockBadge onHand={p.onHand} reorderAt={reorderAt(p)} />
                <LabelStatus part={p} />
              </span>
            </span>
            <span className="text-right">
              <span className="block t-numeral">{formatNumber(p.onHand)}</span>
              <span className="block t-footnote text-(--text-secondary)">on hand</span>
            </span>
            <Icon name="chevronRight" size={20} className="text-(--text-secondary)" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
