import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { formatDate } from "../../lib/format";
import { countSummaryOptions } from "../../lib/stockCounts";
import { Card, cardHeaderClass } from "../ui/Card";
import { Icon } from "../ui/Icon";

// When the shelves were last counted, and how close the system was to what was really there.
export function StockCountTile(): ReactElement | null {
  const query = useQuery(countSummaryOptions());
  const s = query.data;
  if (query.isError) return null;
  return (
    <Card as="section" aria-labelledby="count-tile" className="h-full pb-4">
      <h2 id="count-tile" className={`m-0 ${cardHeaderClass} justify-start gap-2 t-h3`}>
        <Icon name="count" size={20} />
        Stock count
      </h2>
      {s ? (
        <>
          <p className="m-0 mt-2 px-4 t-display text-(--text-primary)">{s.accuracyPct === null ? "—" : `${s.accuracyPct}% accurate`}</p>
          <p className="m-0 mt-1 px-4 t-small-medium text-(--text-secondary)">
            {s.lastCountAt ? `Last counted ${formatDate(s.lastCountAt)}` : "No count has been approved yet"}
            {s.open > 0 ? ` · ${s.open} in progress` : ""}
          </p>
        </>
      ) : (
        <p className="m-0 mt-2 px-4 t-small-medium text-(--text-secondary)">Loading…</p>
      )}
      <Link to="/stock-counts" className="mt-2 inline-flex min-h-(--control-md) items-center px-4 t-body-medium text-(--text-brand) no-underline">
        Open stock counts
      </Link>
    </Card>
  );
}
