import type { ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { RunsOutSoonest as Row } from "../../lib/insights";
import { REORDERS_KEY, requestReorder } from "../../lib/reorders";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Panel, rowClass } from "../ui/Panel";
import { Skeleton } from "../ui/Skeleton";
import { CoverNote } from "./CoverNote";

interface RunsOutSoonestProps {
  rows: Row[] | undefined;
}

// The parts that will be gone first, worked out from how fast they are used. A part that runs out before a
// delivery could arrive is marked, in words.
export function RunsOutSoonest({ rows }: RunsOutSoonestProps): ReactElement {
  const toast = useToast();
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: (r: Row) => requestReorder(r.sku, r.suggestedOrderQty || undefined),
    onSuccess: (_, r) => {
      toast(`${r.name} is on the order list`);
      void client.invalidateQueries({ queryKey: REORDERS_KEY });
    },
  });
  return (
    <Panel
      title="Runs out soonest"
      link={{ to: "/low-stock", label: "Order list" }}
      busy={!rows}
      limit={5}
      alert={add.isError ? <Alert message={add.error.message} /> : undefined}
      emptyText={
        rows && rows.length === 0
          ? "Nothing is running down. Usage figures appear once parts have been issued."
          : undefined
      }
    >
      {rows
        ? rows.map((r) => (
            <li key={r.sku} className={rowClass}>
              <div className="min-w-0 flex-1 basis-40">
                <p className="m-0 truncate t-body-medium text-(--text-primary)">{r.name}</p>
                <p className="m-0 t-caption text-(--text-secondary)">
                  <span className="t-mono">{r.sku}</span> · {r.onHand} on hand
                </p>
              </div>
              <div className="flex items-center gap-2 t-body">
                {r.daysOfCover <= r.leadTimeDays ? (
                  <Badge tone="warning" icon="alert">
                    Before a delivery
                  </Badge>
                ) : null}
                {/* Fixed width so "Runs out in" lines up from row to row whatever the badge and value. */}
                <span className="flex w-32 shrink-0 flex-col items-start">
                  Runs out in <CoverNote days={r.daysOfCover} reason={r.reason} />
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Add ${r.name} to the order list`}
                loading={add.isPending && add.variables?.sku === r.sku}
                onClick={() => add.mutate(r)}
              >
                Add to order list
              </Button>
            </li>
          ))
        : [0, 1, 2].map((i) => (
            <li key={i} className={rowClass} aria-hidden="true">
              <Skeleton className="h-4 w-40" />
            </li>
          ))}
    </Panel>
  );
}
