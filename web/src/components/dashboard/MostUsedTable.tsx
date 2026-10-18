import { Suspense, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Dashboard } from "../../lib/insights";
import { REORDERS_KEY, requestReorder } from "../../lib/reorders";
import { formatNumber } from "../../lib/format";
import { formatINR } from "../../lib/format";
import { canSeeMoney } from "../../lib/auth";
import { Sparkline } from "../charts/lazy";
import { useToast } from "../Toast";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ActionMenu } from "../ui/ActionMenu";
import { Card, cardHeaderClass } from "../ui/Card";
import { DataTable, type Column } from "../ui/DataTable";
import { EmptyState } from "../ui/EmptyState";
import { SkeletonRow } from "../ui/Skeleton";
import { CoverNote } from "./CoverNote";

type Row = Dashboard["mostUsed"][number];

const SHOWN = 5;

export function MostUsedTable({ rows, label }: { rows: Row[] | undefined; label: string }): ReactElement {
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const toast = useToast();
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: (r: Row) => requestReorder(r.sku),
    onSuccess: (_, r) => {
      toast(`${r.name} is on the order list`);
      void client.invalidateQueries({ queryKey: REORDERS_KEY });
    },
  });
  const money = canSeeMoney();
  const columns: Column<Row>[] = [
    { id: "rank", header: "#", cell: (r) => <span className="tabular text-(--text-secondary)">{r.rank}</span> },
    {
      id: "part",
      header: "Part",
      rowHeader: true,
      cell: (r) => (
        <>
          <span className="block t-body-medium text-(--text-primary)">{r.name}</span>
          <span className="t-mono t-caption text-(--text-secondary)">{r.sku}</span>
        </>
      ),
    },
    { id: "units", header: "Units issued", align: "right", cell: (r) => <span className="tabular">{formatNumber(r.units)}</span> },
    ...(money ? [{ id: "value", header: "Value", align: "right" as const, cell: (r: Row) => <span className="whitespace-nowrap tabular">{formatINR(r.value ?? 0)}</span> }] : []),
    {
      id: "trend",
      header: "8-week trend",
      cell: (r) => (
        <Suspense fallback={<span className="block h-8 w-24" />}>
          <Sparkline values={r.trend} />
        </Suspense>
      ),
    },
    {
      id: "cover",
      header: "Days of cover",
      cell: (r) => (r.daysOfCover === null ? <span className="text-(--text-secondary)">—</span> : <CoverNote days={r.daysOfCover} reason={r.reason} />),
    },
    {
      id: "actions",
      header: "Actions",
      srHeader: "Actions",
      align: "right",
      cell: (r) => (
        <ActionMenu
          label={`More actions for ${r.name}`}
          items={[
            { label: "View part", icon: "parts", onSelect: () => navigate(`/parts/${encodeURIComponent(r.sku)}`) },
            { label: "Add to order list", icon: "plus", onSelect: () => add.mutate(r) },
          ]}
        />
      ),
    },
  ];
  return (
    <Card as="section" aria-labelledby="most-used" aria-busy={!rows} className="overflow-hidden">
      <h2 id="most-used" className={`m-0 ${cardHeaderClass} justify-start gap-2 pb-2 t-h3 text-(--text-primary)`}>
        Most used parts
        <span className="t-caption font-normal text-(--text-secondary)">{label}</span>
      </h2>
      {!rows ? (
        <ul className="m-0 list-none p-0" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonRow key={i} />
          ))}
        </ul>
      ) : null}
      {rows && rows.length === 0 ? <EmptyState icon="parts" title="No parts issued yet" text="The parts used most show here, ranked by how much was issued." /> : null}
      {rows && rows.length > 0 ? <DataTable cards caption={`Most used parts, ${label}`} columns={columns} rows={rows.slice(0, SHOWN)} rowKey={(r) => r.sku} /> : null}
      {rows && rows.length > SHOWN ? (
        <div className="border-t border-(--border-subtle) px-4 py-2">
          <Button variant="tertiary" size="sm" onClick={() => setAll(true)}>{`View all ${rows.length}`}</Button>
          <Dialog open={all} onClose={() => setAll(false)} title={`Most used parts, ${label}`} wide>
            {all ? (
              <div className="mt-2 max-h-[60dvh] overflow-y-auto">
                <DataTable cards caption={`All most used parts, ${label}`} columns={columns} rows={rows} rowKey={(r) => r.sku} />
              </div>
            ) : null}
          </Dialog>
        </div>
      ) : null}
    </Card>
  );
}
