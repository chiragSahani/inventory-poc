import type { ReactElement, ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { List } from "../../lib/dashboard";
import { Alert } from "../ui/Alert";
import { Panel } from "../ui/Panel";
import { SkeletonRow } from "../ui/Skeleton";

interface QueryPanelProps<T> {
  title: string;
  link?: { to: string; label: string };
  query: UseQueryResult<List<T>>;
  /** Overrides the server total, e.g. after rows were decided locally. */
  count?: number;
  skeletons: number;
  emptyText: string;
  row: (item: T) => ReactNode;
}

// One panel's loading, error, empty and data states. A failing panel never takes the others down.
export function QueryPanel<T>({ title, link, query, count, skeletons, emptyText, row }: QueryPanelProps<T>): ReactElement {
  if (query.data) {
    const { items, total } = query.data;
    return (
      <Panel title={title} link={link} count={count ?? total} limit={5} emptyText={items.length === 0 ? emptyText : undefined}>
        {items.map(row)}
      </Panel>
    );
  }
  if (query.isError) {
    return (
      <Panel
        title={title}
        link={link}
        alert={<Alert message={query.error.message} onRetry={() => void query.refetch()} />}
      />
    );
  }
  return (
    <Panel title={title} link={link} busy>
      {Array.from({ length: skeletons }, (_, i) => (
        <SkeletonRow key={i} />
      ))}
    </Panel>
  );
}
