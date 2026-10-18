import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { summaryOptions } from "../lib/dashboard";
import { whenOf } from "../lib/format";
import { HttpError } from "../lib/http";
import { requestReorder } from "../lib/reorders";
import {
  PAGE_SIZE,
  SORTS,
  TABS,
  requestsOptions,
  type RequestRow,
  type RequestsParams,
  type Sort,
  type Tab,
} from "../lib/requests";
import { isTypingTarget } from "../lib/scanner";
import { useDecisions } from "../hooks/useDecisions";
import { useNow } from "../hooks/useNow";
import { usePageInRange } from "../hooks/usePageInRange";
import { DeclineDialog } from "../components/dashboard/DeclineDialog";
import { UndoToast } from "../components/dashboard/UndoToast";
import { columnsFor, type RowContext } from "../components/requests/columns";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Checkbox } from "../components/ui/Checkbox";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { Pagination } from "../components/ui/Pagination";
import { SearchField } from "../components/ui/SearchField";
import { Select } from "../components/ui/Select";
import { SkeletonRow } from "../components/ui/Skeleton";
import { Tabs, tabId } from "../components/ui/Tabs";

const LABELS: Record<Tab, string> = { pending: "Pending", approved: "Approved", declined: "Declined", all: "All" };
const NOTE = "The stock moves as soon as a manager or the owner approves: out for an issue, in for a delivery. Undo within 10 seconds.";

const asTab = (v: string | null): Tab => TABS.find((t) => t === v) ?? "pending";
const asSort = (v: string | null): Sort => SORTS.find((s) => s.value === v)?.value ?? "oldest";

function useParams(): [RequestsParams, (changes: Record<string, string | null>) => void] {
  const [search, setSearch] = useSearchParams();
  const params: RequestsParams = {
    status: asTab(search.get("status")),
    q: search.get("q") ?? "",
    mechanic: search.get("mechanic") ?? "",
    sort: asSort(search.get("sort")),
    page: Math.max(1, Number(search.get("page")) || 1),
  };
  // Anything but a page change goes back to page 1. Empty values and defaults leave the URL tidy.
  const change = (changes: Record<string, string | null>): void =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!("page" in changes)) next.delete("page");
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  return [params, change];
}

function subtitle(waiting: number, oldest: string | null | undefined): string {
  if (waiting === 0) return "Nothing is waiting for you.";
  return oldest ? `${waiting} waiting · the oldest is from ${whenOf(oldest)}` : `${waiting} waiting`;
}

export function RequestsPage(): ReactElement {
  const auth = useAuth();
  const toast = useToast();
  const decisions = useDecisions();
  const searchRef = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  const [params, change] = useParams();
  const [text, setText] = useState(params.q);
  const [declining, setDeclining] = useState<RequestRow | null>(null);
  const [reordered, setReordered] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ key: string; ids: Set<string> }>({ key: "", ids: new Set() });
  const now = useNow(true);
  const query = useQuery(requestsOptions(params));
  const summary = useQuery(summaryOptions()).data;
  const data = query.data;
  usePageInRange(params.page, PAGE_SIZE, data?.total, (page) => change({ page: String(page) }));

  const paramsKey = JSON.stringify(params);
  const selected = useMemo(() => (picked.key === paramsKey ? picked.ids : new Set<string>()), [picked, paramsKey]);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (auth.status !== "signedIn") return <></>;
  const myRole = auth.user.role === "admin" ? "admin" : "manager";
  const rows = data?.items ?? [];

  const search = (value: string): void => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => change({ q: value.trim() }), 300);
  };
  const setSelection = (ids: Set<string>): void => setPicked({ key: paramsKey, ids });
  const toggle = (id: string, on: boolean): void => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelection(next);
  };
  const reorder = (row: RequestRow): void => {
    setProblem(null);
    requestReorder(row.sku)
      .then(() => {
        setReordered((s) => new Set(s).add(row.sku));
        toast(`Added ${row.partName} to the order list`);
      })
      .catch((e: unknown) => setProblem(e instanceof HttpError ? e.message : "Couldn't tell the owner."));
  };

  const ctx: RowContext = {
    tab: params.status,
    now,
    myRole,
    myId: auth.user.id,
    local: decisions.local,
    selected,
    allSelected: rows.length > 0 && rows.every((r) => selected.has(r.id)),
    someSelected: rows.some((r) => selected.has(r.id)),
    requestedReorder: reordered,
    onToggle: toggle,
    onToggleAll: (on) => setSelection(on ? new Set(rows.map((r) => r.id)) : new Set()),
    onApprove: (row) => decisions.approve(row.id),
    onDecline: setDeclining,
    onReorder: reorder,
    onUndo: (row) => decisions.undo(row.id),
  };
  const columns = columnsFor(ctx, params.sort);
  const totals = data?.totals;
  const waiting = Math.max(0, (totals?.pending ?? summary?.pendingRequests ?? 0) - decisions.resolved);
  const count = (t: Tab): number | undefined => {
    if (!totals) return undefined;
    return t === "pending" ? waiting : totals[t];
  };

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8">
      <header>
        <h1 className="m-0 t-h1 text-(--text-primary)">Requests</h1>
        <p className="m-0 mt-1 t-small text-(--text-secondary)">{subtitle(waiting, summary?.oldestPendingAt)}</p>
      </header>

      {problem ?? decisions.error ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={problem ?? decisions.error ?? ""} />
        </div>
      ) : null}
      {query.isError && !data ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}

      <div className="mt-6">
        <Tabs
          id="requests"
          label="Request status"
          value={params.status}
          onChange={(status) => change({ status: status === "pending" ? null : status })}
          tabs={TABS.map((t) => ({ value: t, label: LABELS[t], count: count(t) }))}
        />
      </div>

      <Card
        as="section"
        aria-busy={query.isPending}
        className="mt-3 overflow-hidden"
      >
        <div role="tabpanel" id="requests-panel" aria-labelledby={tabId("requests", params.status)}>
          <div className="flex flex-wrap items-center gap-3 border-b border-(--border-subtle) p-4">
            <SearchField
              inputRef={searchRef}
              label="Search part, code or department"
              placeholder="Search part, code or department"
              value={text}
              onChange={search}
            />
            <Select
              label="Department"
              className="[&>label]:sr-only min-w-44"
              value={params.mechanic}
              placeholder="All departments"
              options={(data?.mechanics ?? []).map((m) => ({ value: m, label: m }))}
              onChange={(mechanic) => change({ mechanic })}
            />
            <Select
              label="Sort by"
              className="[&>label]:sr-only min-w-44"
              value={params.sort}
              options={SORTS}
              onChange={(sort) => change({ sort: sort === "oldest" ? null : sort })}
            />
          </div>

          <div aria-live="polite">
            {selected.size > 0 ? (
              <div className="flex flex-wrap items-center gap-3 bg-(--bg-selected) px-4 py-2">
                <p className="m-0 t-body-medium text-(--text-primary)">{selected.size} selected</p>
                <Button variant="tertiary" size="sm" onClick={() => setSelection(new Set())}>
                  Clear selection
                </Button>
              </div>
            ) : null}
          </div>

          {query.isPending ? (
            <ul className="m-0 list-none p-0" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <SkeletonRow key={i} />
              ))}
            </ul>
          ) : (
            <DataTable
              caption={`${LABELS[params.status]} requests`}
              columns={columns.map((c) =>
                c.id === "select"
                  ? { ...c, header: <SelectAll ctx={ctx} />, srHeader: undefined }
                  : c,
              )}
              rows={rows}
              rowKey={(r) => r.id}
              rowClass={(r) => (selected.has(r.id) ? "bg-(--bg-selected)" : "")}
            />
          )}
          {!query.isPending && rows.length === 0 ? (
            <p className="m-0 px-4 py-8 text-center t-body text-(--text-secondary)">No requests here.</p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-subtle) px-4 py-3">
            <p className="m-0 t-small-medium text-(--text-secondary)">
              {data ? `${data.total} ${params.status === "all" ? "requests" : LABELS[params.status].toLowerCase()}` : ""}
            </p>
            {params.status === "pending" ? <p className="m-0 t-caption text-(--text-secondary)">{NOTE}</p> : null}
            {data ? (
              <Pagination page={params.page} pageSize={PAGE_SIZE} total={data.total} onChange={(page) => change({ page: String(page) })} />
            ) : null}
          </div>
        </div>
      </Card>

      <DeclineDialog
        open={declining !== null}
        onCancel={() => setDeclining(null)}
        onConfirm={(reason) => {
          if (declining) decisions.decline(declining.id, reason || undefined);
          setDeclining(null);
        }}
      />
      <UndoToast decisions={decisions} />
    </main>
  );
}

function SelectAll({ ctx }: { ctx: RowContext }): ReactElement {
  return (
    <Checkbox
      checked={ctx.allSelected}
      indeterminate={ctx.someSelected && !ctx.allSelected}
      label="Select all requests on this page"
      onChange={ctx.onToggleAll}
    />
  );
}
