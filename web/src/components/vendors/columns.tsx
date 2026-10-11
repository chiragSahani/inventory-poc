import { Link } from "react-router-dom";
import { canSeeMoney } from "../../lib/auth";
import { formatNumber, formatRupees } from "../../lib/format";
import type { Vendor } from "../../lib/vendors";
import { ActionMenu, type MenuItem } from "../ui/ActionMenu";
import { Badge } from "../ui/Badge";
import type { Column } from "../ui/DataTable";
import type { VendorAction } from "./VendorConfirmDialog";

export interface VendorContext {
  canManage: boolean;
  canDelete: boolean;
  onEdit: (v: Vendor) => void;
  onAction: (v: Vendor, a: VendorAction) => void;
}

function menu(v: Vendor, ctx: VendorContext): MenuItem[] {
  const items: MenuItem[] = [{ label: "Edit", icon: "edit", onSelect: () => ctx.onEdit(v) }];
  items.push(
    v.blacklisted
      ? { label: "Reinstate", icon: "check", onSelect: () => ctx.onAction(v, "reinstate") }
      : { label: "Blacklist", icon: "alert", danger: true, onSelect: () => ctx.onAction(v, "blacklist") },
  );
  if (ctx.canDelete) items.push({ label: "Delete", icon: "trash", danger: true, onSelect: () => ctx.onAction(v, "delete") });
  return items;
}

export function vendorColumns(ctx: VendorContext): Column<Vendor>[] {
  const all: Column<Vendor>[] = [
    {
      id: "name",
      header: "Vendor",
      rowHeader: true,
      cell: (v) => (
        <>
          <Link to={`/vendors/${encodeURIComponent(v.id)}`} className="t-body-medium text-(--text-brand) no-underline hover:underline">
            {v.name}
          </Link>
          {v.blacklisted && v.blacklistReason ? <span className="block t-caption text-(--text-secondary)">{v.blacklistReason}</span> : null}
        </>
      ),
    },
    { id: "contact", header: "Contact", cell: (v) => <span className="t-body">{v.contactName ?? v.waPhone ?? "—"}</span> },
    {
      id: "parts",
      header: "Parts",
      align: "right",
      cell: (v) => (
        <Link to={`/parts?vendor=${v.id}`} className="t-body-medium text-(--text-brand) no-underline hover:underline" aria-label={`${formatNumber(v.partCount ?? 0)} parts from ${v.name}`}>
          {formatNumber(v.partCount ?? 0)}
        </Link>
      ),
    },
    {
      id: "open",
      header: "Open orders",
      align: "right",
      cell: (v) => <span className="tabular t-body">{formatNumber(v.stats?.openOrders ?? 0)}</span>,
    },
    {
      id: "lead",
      header: "Lead time",
      align: "right",
      cell: (v) => <span className="tabular t-body">{v.stats?.avgLeadDays != null ? `${v.stats.avgLeadDays} days` : `${v.leadDays} days (usual)`}</span>,
    },
    { id: "ontime", header: "On time", align: "right", cell: (v) => <span className="tabular t-body">{v.stats?.onTimePct != null ? `${v.stats.onTimePct}%` : "—"}</span> },
    {
      id: "spend",
      header: "Spend this year",
      align: "right",
      cell: (v) => <span className="tabular t-body">{v.stats?.spendThisYear ? formatRupees(v.stats.spendThisYear) : "—"}</span>,
    },
    {
      id: "status",
      header: "Status",
      cell: (v) => (v.blacklisted ? <Badge tone="danger" icon="alert">Blacklisted</Badge> : <Badge tone="success" icon="check">Active</Badge>),
    },
  ];
  const columns = canSeeMoney() ? all : all.filter((c) => c.id !== "spend");
  if (!ctx.canManage) return columns;
  return [
    ...columns,
    { id: "actions", header: null, srHeader: "Actions", align: "right", cell: (v) => <ActionMenu label={`More actions for ${v.name}`} items={menu(v, ctx)} /> },
  ];
}
