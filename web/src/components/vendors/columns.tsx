import { Link } from "react-router-dom";
import { formatNumber } from "../../lib/format";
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
  const columns: Column<Vendor>[] = [
    {
      id: "name",
      header: "Vendor",
      rowHeader: true,
      cell: (v) => (
        <>
          <span className="t-callout font-semibold text-(--text-primary)">{v.name}</span>
          {v.blacklisted && v.blacklistReason ? <span className="block t-footnote text-(--text-secondary)">{v.blacklistReason}</span> : null}
        </>
      ),
    },
    { id: "phone", header: "WhatsApp", cell: (v) => <span className="t-footnote t-mono">{v.waPhone ?? "—"}</span> },
    { id: "gstin", header: "GSTIN", cell: (v) => <span className="t-footnote t-mono">{v.gstin ?? "—"}</span> },
    { id: "lead", header: "Lead time", cell: (v) => <span className="t-callout">{v.leadDays} days</span> },
    {
      id: "parts",
      header: "Parts",
      align: "right",
      cell: (v) => (
        <Link to={`/parts?vendor=${v.id}`} className="t-callout font-semibold text-(--text-brand) no-underline hover:underline" aria-label={`${formatNumber(v.partCount ?? 0)} parts from ${v.name}`}>
          {formatNumber(v.partCount ?? 0)}
        </Link>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (v) => (v.blacklisted ? <Badge tone="danger" icon="alert">Blacklisted</Badge> : <Badge tone="success" icon="check">Active</Badge>),
    },
  ];
  if (!ctx.canManage) return columns;
  return [
    ...columns,
    { id: "actions", header: null, srHeader: "Actions", align: "right", cell: (v) => <ActionMenu label={`More actions for ${v.name}`} items={menu(v, ctx)} /> },
  ];
}
