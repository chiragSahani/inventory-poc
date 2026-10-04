import type { ReactElement } from "react";
import { formatNumber, whenOf } from "../../lib/format";
import type { LowStockItem } from "../../lib/lowStock";
import { Checkbox } from "../ui/Checkbox";
import type { Column } from "../ui/DataTable";
import { Meter } from "../ui/Meter";
import { StockBadge } from "../ui/StockBadge";

export interface PickContext {
  items: LowStockItem[];
  selected: Set<string>;
  qty: Record<string, string>;
  onToggle: (id: string, on: boolean) => void;
  onToggleAll: (on: boolean) => void;
  onQty: (id: string, value: string) => void;
}

function PartCell({ item }: { item: LowStockItem }): ReactElement {
  return (
    <>
      <span className="block t-body font-semibold text-(--text-primary)">{item.name}</span>
      <span className="t-mono t-footnote text-(--text-secondary)">{item.partNo ?? item.partId}</span>
    </>
  );
}

function OnHandCell({ item }: { item: LowStockItem }): ReactElement {
  return (
    <span className="flex items-center gap-3">
      <span className="block w-16">
        <Meter
          value={item.onHand}
          max={Math.max(item.reorderAt, item.onHand, 1)}
          tone={item.onHand <= 0 ? "danger" : "warning"}
          label={`${item.name}: ${formatNumber(item.onHand)} on hand, reorder at ${formatNumber(item.reorderAt)}`}
        />
      </span>
      <span className="t-body tabular">{formatNumber(item.onHand)}</span>
    </span>
  );
}

const part: Column<LowStockItem> = {
  id: "part",
  header: "Part",
  rowHeader: true,
  cell: (i) => <PartCell item={i} />,
};
const onHand: Column<LowStockItem> = {
  id: "onHand",
  header: "On hand",
  cell: (i) => <OnHandCell item={i} />,
};
const stock: Column<LowStockItem> = {
  id: "stock",
  header: "Stock",
  cell: (i) => <StockBadge onHand={i.onHand} reorderAt={i.reorderAt} />,
};
const reorderAt: Column<LowStockItem> = {
  id: "reorderAt",
  header: "Reorder at",
  align: "right",
  cell: (i) => <span className="t-body tabular">{formatNumber(i.reorderAt)}</span>,
};

export function toOrderColumns(ctx: PickContext): Column<LowStockItem>[] {
  const all = ctx.items.length > 0 && ctx.items.every((i) => ctx.selected.has(i.partId));
  const some = ctx.items.some((i) => ctx.selected.has(i.partId));
  return [
    {
      id: "select",
      header: (
        <Checkbox
          checked={all}
          indeterminate={some && !all}
          label="Select all parts"
          onChange={ctx.onToggleAll}
        />
      ),
      cell: (i) => (
        <Checkbox
          checked={ctx.selected.has(i.partId)}
          label={`Select ${i.name}`}
          onChange={(on) => ctx.onToggle(i.partId, on)}
        />
      ),
    },
    part,
    onHand,
    reorderAt,
    {
      id: "qty",
      header: "Order qty",
      align: "right",
      cell: (i) => (
        <input
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={ctx.qty[i.partId] ?? String(i.suggestedQty)}
          onChange={(e) => ctx.onQty(i.partId, e.target.value)}
          aria-label={`Order quantity for ${i.name}`}
          className="h-(--control-sm) w-20 rounded-(--radius-md) border border-(--border-strong) bg-(--bg-surface) px-2 text-right font-[inherit] t-body tabular text-(--text-primary)"
        />
      ),
    },
    stock,
  ];
}

export const orderedColumns: Column<LowStockItem>[] = [
  part,
  onHand,
  {
    id: "orderedQty",
    header: "Ordered qty",
    align: "right",
    cell: (i) => <span className="t-body tabular">{formatNumber(i.orderedQty ?? 0)}</span>,
  },
  {
    id: "orderedAt",
    header: "Ordered",
    cell: (i) => (
      <span className="t-callout text-(--text-secondary)">{i.orderedAt ? whenOf(i.orderedAt) : "—"}</span>
    ),
  },
  stock,
];
