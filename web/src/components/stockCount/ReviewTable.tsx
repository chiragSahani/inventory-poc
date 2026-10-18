import type { ReactElement } from "react";
import { canSeeMoney } from "../../lib/auth";
import { formatNumber, formatRupees } from "../../lib/format";
import type { CountDetail, CountLine } from "../../lib/stockCounts";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { DataTable, type Column } from "../ui/DataTable";

const valueColumn: Column<CountLine> = { id: "value", header: "Value", align: "right", cell: (l) => <span className="tabular t-body">{formatRupees(l.valueDelta ?? 0)}</span> };

const columns: Column<CountLine>[] = [
  { id: "part", header: "Part", rowHeader: true, cell: (l) => (<><span className="t-body-medium">{l.name}</span><span className="block t-caption text-(--text-secondary) t-mono">{l.sku}</span></>) },
  { id: "expected", header: "System had", align: "right", cell: (l) => <span className="tabular">{formatNumber(l.expected ?? 0)}</span> },
  { id: "counted", header: "Counted", align: "right", cell: (l) => <span className="tabular">{formatNumber(l.counted ?? 0)}</span> },
  {
    id: "diff",
    header: "Difference",
    align: "right",
    cell: (l) => {
      const v = l.variance ?? 0;
      return v === 0 ? <Badge tone="success" icon="check">Matches</Badge> : <Badge tone="warning" icon="alert">{v < 0 ? `Short ${-v}` : `Over ${v}`}</Badge>;
    },
  },
];

function Tile({ label, value, hint }: { label: string; value: string; hint: string }): ReactElement {
  return (
    <Card className="p-5">
      <p className="m-0 t-small-medium text-(--text-secondary)">{label}</p>
      <p className="m-0 mt-1 t-display text-(--text-primary)">{value}</p>
      <p className="m-0 mt-1 t-small-medium text-(--text-secondary)">{hint}</p>
    </Card>
  );
}

export function ReviewTable({ count }: { count: CountDetail }): ReactElement {
  const money = canSeeMoney();
  const counted = count.lines.filter((l) => l.counted !== null);
  const off = counted.filter((l) => (l.variance ?? 0) !== 0);
  const net = counted.reduce((a, l) => a + (l.valueDelta ?? 0), 0);
  const gross = counted.reduce((a, l) => a + Math.abs(l.valueDelta ?? 0), 0);
  const skipped = count.lines.length - counted.length;
  const accuracy = counted.length === 0 ? null : Math.round(((counted.length - off.length) / counted.length) * 100);
  return (
    <div className="grid gap-4">
      <div className={`grid gap-4 ${money ? "min-[600px]:grid-cols-3" : "min-[600px]:grid-cols-2"}`}>
        <Tile label="Accuracy" value={accuracy === null ? "—" : `${accuracy}%`} hint={`${counted.length - off.length} of ${counted.length} counted parts matched`} />
        {money ? <Tile label="Net difference" value={formatRupees(net)} hint={net < 0 ? "Worth less than the system thought" : "Worth the same or more"} /> : null}
        {money ? <Tile label="All differences" value={formatRupees(gross)} hint={skipped > 0 ? `${skipped} not counted, left as they are` : "Every part was counted"} /> : <Tile label="Not counted" value={String(skipped)} hint={skipped > 0 ? "Left as they are" : "Every part was counted"} />}
      </div>
      <Card as="section" aria-labelledby="variances" className="overflow-hidden">
        <h2 id="variances" className="m-0 px-5 pt-5 t-h3">
          Counted parts
        </h2>
        <div className="mt-2">
          {counted.length === 0 ? (
            <p className="m-0 px-5 pb-5 t-body text-(--text-secondary)">Nothing has been counted yet.</p>
          ) : (
            <DataTable cards caption="Counted parts" columns={money ? [...columns, valueColumn] : columns} rows={[...off, ...counted.filter((l) => (l.variance ?? 0) === 0)]} rowKey={(l) => l.sku} />
          )}
        </div>
      </Card>
    </div>
  );
}
