import { Link } from "react-router-dom";
import type { ReactElement } from "react";
import { formatNumber } from "../../lib/format";
import { reorderAt, type Part, type PartSort } from "../../lib/parts";
import { ActionMenu, type MenuItem } from "../ui/ActionMenu";
import { Badge } from "../ui/Badge";
import { Checkbox } from "../ui/Checkbox";
import type { Column } from "../ui/DataTable";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { Meter, type MeterTone } from "../ui/Meter";
import { StockBadge, stockLevel } from "../ui/StockBadge";

export interface PartsContext {
  sort: PartSort;
  dir: "asc" | "desc";
  selected: Map<string, Part>;
  canPrint: boolean;
  canManage: boolean;
  canDelete: boolean;
  onSort: (sort: PartSort) => void;
  onToggle: (part: Part, on: boolean) => void;
  onToggleAll: (on: boolean) => void;
  onPrint: (part: Part) => void;
  onEdit: (part: Part) => void;
  onOpen: (part: Part) => void;
  onDelete: (part: Part) => void;
  rows: Part[];
}

const TONES: Record<ReturnType<typeof stockLevel>, MeterTone> = { ok: "success", low: "warning", out: "danger" };

export function LabelStatus({ part }: { part: Part }): ReactElement {
  if (part.printedAt) {
    return (
      <span className="inline-flex items-center gap-1 t-subhead text-(--text-secondary)">
        <Icon name="check" size={16} className="text-(--success-fg)" />
        Printed
      </span>
    );
  }
  return (
    <Badge tone="info" icon="printer">
      Not printed
    </Badge>
  );
}

/** A 64px bar against twice the reorder level, then the number. With no reorder level the bar is full while there is stock. */
export function OnHand({ part }: { part: Part }): ReactElement {
  const level = stockLevel(part.onHand, reorderAt(part));
  const max = reorderAt(part) > 0 ? reorderAt(part) * 2 : Math.max(part.onHand, 1);
  return (
    <span className="inline-flex items-center justify-end gap-3">
      <span className="w-16">
        <Meter value={part.onHand} max={max} tone={TONES[level]} label={`Stock level for ${part.name}`} />
      </span>
      <span className="min-w-10 text-right t-callout font-semibold tabular">{formatNumber(part.onHand)}</span>
    </span>
  );
}

export function menuItems(part: Part, ctx: PartsContext): MenuItem[] {
  const items: MenuItem[] = [];
  if (ctx.canManage) items.push({ label: "Edit", icon: "edit", onSelect: () => ctx.onEdit(part) });
  if (ctx.canManage) items.push({ label: "Adjust stock", icon: "sliders", onSelect: () => ctx.onOpen(part) });
  items.push({ label: "View history", icon: "history", onSelect: () => ctx.onOpen(part) });
  if (ctx.canDelete) items.push({ label: "Delete", icon: "trash", danger: true, onSelect: () => ctx.onDelete(part) });
  return items;
}

const sortOf = (ctx: PartsContext, id: PartSort): "ascending" | "descending" | undefined => {
  if (ctx.sort !== id) return undefined;
  return ctx.dir === "asc" ? "ascending" : "descending";
};

export function columnsFor(ctx: PartsContext): Column<Part>[] {
  const sortable = (id: PartSort): Pick<Column<Part>, "sort" | "onSort"> => ({ sort: sortOf(ctx, id), onSort: () => ctx.onSort(id) });
  const all = ctx.rows.length > 0 && ctx.rows.every((p) => ctx.selected.has(p.sku));
  const some = ctx.rows.some((p) => ctx.selected.has(p.sku));
  const columns: Column<Part>[] = [
    {
      id: "part",
      header: "Part",
      rowHeader: true,
      ...sortable("name"),
      cell: (p) => (
        <>
          <Link to={`/parts/${encodeURIComponent(p.sku)}`} className="t-callout font-semibold text-(--text-primary) no-underline hover:underline">
            {p.name}
          </Link>
          {p.partNo ? <span className="block t-footnote t-mono text-(--text-secondary)">{p.partNo}</span> : null}
        </>
      ),
    },
    { id: "code", header: "Code", ...sortable("code"), cell: (p) => <span className="t-footnote t-mono">{p.sku}</span> },
    { id: "category", header: "Category", ...sortable("category"), cell: (p) => <span className="t-callout">{p.category ?? "—"}</span> },
    { id: "rack", header: "Rack", cell: (p) => <span className="t-footnote t-mono">{p.rack ?? "—"}</span> },
    { id: "onHand", header: "On hand", align: "right", ...sortable("onHand"), cell: (p) => <OnHand part={p} /> },
    { id: "stock", header: "Stock", ...sortable("stock"), cell: (p) => <StockBadge onHand={p.onHand} reorderAt={reorderAt(p)} /> },
    { id: "label", header: "Label", ...sortable("label"), cell: (p) => <LabelStatus part={p} /> },
    {
      id: "actions",
      header: null,
      srHeader: "Actions",
      align: "right",
      cell: (p) => (
        <span className="inline-flex items-center justify-end gap-1">
          {ctx.canPrint ? <IconButton label={`Print label for ${p.name}`} icon="printer" onClick={() => ctx.onPrint(p)} className="size-(--control-sm)" /> : null}
          <ActionMenu label={`More actions for ${p.name}`} items={menuItems(p, ctx)} />
        </span>
      ),
    },
  ];
  if (!ctx.canPrint) return columns;
  const pick: Column<Part> = {
    id: "select",
    header: <Checkbox label="Select all parts on this page" checked={all} indeterminate={some && !all} onChange={ctx.onToggleAll} />,
    cell: (p) => <Checkbox label={`Select ${p.name}`} checked={ctx.selected.has(p.sku)} onChange={(on) => ctx.onToggle(p, on)} />,
  };
  return [pick, ...columns];
}
