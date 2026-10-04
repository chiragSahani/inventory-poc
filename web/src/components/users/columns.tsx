import type { ReactElement } from "react";
import type { Role } from "../../lib/auth";
import { whenOf } from "../../lib/format";
import { ROLE_LABEL, type UserAction, type UserRow, type UserStatus } from "../../lib/users";
import { ActionMenu, type MenuItem } from "../ui/ActionMenu";
import { Avatar } from "../ui/Avatar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import type { Column } from "../ui/DataTable";

export interface UserRowContext {
  myId: string;
  actionsFor: (user: UserRow) => UserAction[];
  onAction: (user: UserRow, action: UserAction) => void;
  onResend: (user: UserRow) => void;
}

function RoleBadge({ role }: { role: Role }): ReactElement {
  return <Badge tone={role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[role]}</Badge>;
}

function StatusBadge({ status }: { status: UserStatus }): ReactElement {
  if (status === "active") return <Badge tone="success" icon="check">Active</Badge>;
  if (status === "invited") return <Badge tone="info" icon="mail">Invite sent</Badge>;
  return <Badge tone="neutral">Disabled</Badge>;
}

function NameCell({ user, you }: { user: UserRow; you: boolean }): ReactElement {
  return (
    <span className="flex items-center gap-3">
      <Avatar name={user.name} />
      <span className="min-w-0">
        <span className="block t-body font-semibold text-(--text-primary)">
          {user.name}
          {you ? <span className="font-normal text-(--text-secondary)"> (you)</span> : null}
        </span>
        <span className="block truncate t-footnote text-(--text-secondary)">{user.email ?? "No email"}</span>
      </span>
    </span>
  );
}

const ITEM: Record<UserAction, Omit<MenuItem, "onSelect">> = {
  role: { label: "Change role", icon: "users" },
  reset: { label: "Reset password", icon: "mail" },
  disable: { label: "Disable", icon: "close", danger: true },
  enable: { label: "Enable", icon: "check" },
};

function Actions({ user, ctx }: { user: UserRow; ctx: UserRowContext }): ReactElement | null {
  const actions = ctx.actionsFor(user);
  if (user.id === ctx.myId) return null;
  return (
    <span className="inline-flex items-center justify-end gap-1">
      {user.status === "invited" ? (
        <Button variant="tertiary" size="sm" aria-label={`Resend invite to ${user.name}`} onClick={() => ctx.onResend(user)}>
          Resend invite
        </Button>
      ) : null}
      {actions.length > 0 ? (
        <ActionMenu
          label={`More actions for ${user.name}`}
          items={actions.map((a) => ({ ...ITEM[a], onSelect: () => ctx.onAction(user, a) }))}
        />
      ) : null}
    </span>
  );
}

export function userColumns(ctx: UserRowContext): Column<UserRow>[] {
  return [
    { id: "name", header: "Name", rowHeader: true, cell: (u) => <NameCell user={u} you={u.id === ctx.myId} /> },
    { id: "role", header: "Role", cell: (u) => <RoleBadge role={u.role} /> },
    { id: "status", header: "Status", cell: (u) => <StatusBadge status={u.status} /> },
    {
      id: "lastActive",
      header: "Last active",
      cell: (u) => <span className="whitespace-nowrap t-callout text-(--text-secondary)">{u.lastActiveAt ? whenOf(u.lastActiveAt) : "Never"}</span>,
    },
    { id: "actions", header: "Actions", srHeader: "Actions", align: "right", cell: (u) => <Actions user={u} ctx={ctx} /> },
  ];
}
