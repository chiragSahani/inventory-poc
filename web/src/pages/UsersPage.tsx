import { useState, type ReactElement } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchText } from "../hooks/useSearchText";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import {
  USERS_KEY,
  resendLink,
  updateUser,
  userActions,
  usersOptions,
  type RoleFilter,
  type StaffRole,
  type UserAction,
  type UserRow,
} from "../lib/users";
import { useToast } from "../components/Toast";
import { AddUserDialog } from "../components/users/AddUserDialog";
import { DisableDialog } from "../components/users/DisableDialog";
import { RoleDialog } from "../components/users/RoleDialog";
import { userColumns, type UserRowContext } from "../components/users/columns";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { SearchField } from "../components/ui/SearchField";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { SkeletonRow } from "../components/ui/Skeleton";

type Open = { kind: "add" } | { kind: "role"; user: UserRow } | { kind: "disable"; user: UserRow } | null;
type Change = { user: UserRow; role?: StaffRole; disabled?: boolean };

const asRole = (v: string | null): RoleFilter => (v === "manager" || v === "store" ? v : "all");

export function UsersPage(): ReactElement {
  const auth = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const [search, change] = useUrlParams();
  const role = asRole(search.get("role"));
  const q = search.get("q") ?? "";
  const [text, setText] = useSearchText(q, (value) => change({ q: value }));
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const query = useQuery({ ...usersOptions(role, q), placeholderData: keepPreviousData });

  const done = (message: string): void => {
    setProblem(null);
    setOpen(null);
    toast(message);
  };
  const failed = (e: Error): void => {
    setOpen(null);
    setProblem(e.message);
  };
  const patch = useMutation({
    mutationFn: ({ user, ...changes }: Change) => updateUser(user.id, changes),
    onSuccess: (r) => done(r.message),
    onError: failed,
    onSettled: () => client.invalidateQueries({ queryKey: USERS_KEY }),
  });
  const resend = useMutation({
    mutationFn: (user: UserRow) => resendLink(user.id),
    onSuccess: (r) => done(r.message),
    onError: failed,
  });

  const myId = auth.status === "signedIn" ? auth.user.id : "";
  const data = query.data;
  const rows = data?.items ?? [];
  const onAction = (user: UserRow, action: UserAction): void => {
    if (action === "role") setOpen({ kind: "role", user });
    else if (action === "disable") setOpen({ kind: "disable", user });
    else if (action === "enable") patch.mutate({ user, disabled: false });
    else resend.mutate(user);
  };
  const ctx: UserRowContext = {
    myId,
    actionsFor: (u) => userActions(u, myId),
    onAction,
    onResend: (u) => resend.mutate(u),
  };

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="m-0 t-title text-(--text-primary)">Users</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">
            People who can sign in. Managers approve requests with the owner; storekeepers scan, issue and receive parts.
          </p>
        </div>
        <Button icon="plus" onClick={() => setOpen({ kind: "add" })}>
          Add user
        </Button>
      </header>

      {problem ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={problem} />
        </div>
      ) : null}
      {query.isError && !data ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}

      <Card
        as="section"
        aria-busy={query.isPending}
        aria-labelledby="users-heading"
        className="mt-8 overflow-hidden"
      >
        <h2 id="users-heading" className="sr-only">
          People
        </h2>
        <div className="flex flex-wrap items-center gap-3 border-b border-(--border-subtle) p-4">
          <SearchField
            label="Search name or email"
            placeholder="Search name or email"
            value={text}
            onChange={setText}
          />
          <SegmentedControl
            label="Role"
            value={role}
            onChange={(r) => change({ role: r === "all" ? null : r })}
            options={[
              { value: "all", label: "All", count: data?.totals.all },
              { value: "manager", label: "Managers", count: data?.totals.manager },
              { value: "store", label: "Storekeepers", count: data?.totals.store },
            ]}
          />
        </div>

        {query.isPending ? (
          <ul className="m-0 list-none p-0" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <SkeletonRow key={i} />
            ))}
          </ul>
        ) : null}
        {data && rows.length === 0 ? (
          <EmptyState
            icon="users"
            title="No one matches"
            text="Try another name or email, or show all roles."
          />
        ) : null}
        {rows.length > 0 ? (
          <DataTable cards caption="Users" columns={userColumns(ctx)} rows={rows} rowKey={(u) => u.id} />
        ) : null}
        <p aria-live="polite" className="sr-only">
          {data ? `${rows.length} ${rows.length === 1 ? "person" : "people"}` : ""}
        </p>
      </Card>

      {open?.kind === "add" ? <AddUserDialog onClose={() => setOpen(null)} /> : null}
      {open?.kind === "role" ? (
        <RoleDialog
          user={open.user}
          saving={patch.isPending}
          onCancel={() => setOpen(null)}
          onSave={(r) => patch.mutate({ user: open.user, role: r })}
        />
      ) : null}
      {open?.kind === "disable" ? (
        <DisableDialog
          user={open.user}
          saving={patch.isPending}
          onCancel={() => setOpen(null)}
          onConfirm={() => patch.mutate({ user: open.user, disabled: true })}
        />
      ) : null}
    </main>
  );
}
