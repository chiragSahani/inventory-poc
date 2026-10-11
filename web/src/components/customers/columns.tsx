import type { Customer } from "../../lib/customers";
import { ActionMenu, type MenuItem } from "../ui/ActionMenu";
import type { Column } from "../ui/DataTable";

export interface CustomerContext {
  canEdit: boolean;
  canRemove: boolean;
  onEdit: (c: Customer) => void;
  onRemove: (c: Customer) => void;
}

function menu(c: Customer, ctx: CustomerContext): MenuItem[] {
  const items: MenuItem[] = [];
  if (ctx.canEdit) items.push({ label: "Edit", icon: "edit", onSelect: () => ctx.onEdit(c) });
  if (ctx.canRemove) items.push({ label: "Remove", icon: "trash", danger: true, onSelect: () => ctx.onRemove(c) });
  return items;
}

export function customerColumns(ctx: CustomerContext): Column<Customer>[] {
  const columns: Column<Customer>[] = [
    { id: "name", header: "Customer", rowHeader: true, cell: (c) => <span className="t-body-medium text-(--text-primary)">{c.name}</span> },
    { id: "phone", header: "Phone", cell: (c) => <span className="t-body">{c.phone ?? "—"}</span> },
    { id: "email", header: "Email", cell: (c) => <span className="t-body">{c.email ?? "—"}</span> },
    { id: "gstin", header: "GSTIN", cell: (c) => <span className="t-body t-mono">{c.gstin ?? "—"}</span> },
  ];
  if (!ctx.canEdit && !ctx.canRemove) return columns;
  return [
    ...columns,
    { id: "actions", header: null, srHeader: "Actions", align: "right", cell: (c) => <ActionMenu label={`More actions for ${c.name}`} items={menu(c, ctx)} /> },
  ];
}
