import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchText } from "../hooks/useSearchText";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import { useToast } from "../components/Toast";
import {
  INVOICES_KEY,
  PERIODS,
  TABS,
  checkMailbox,
  invoicesOptions,
  type InvoiceFilters,
  type InvoiceTab,
  type Period,
} from "../lib/invoices";
import { MailboxAlert } from "../components/invoices/MailboxAlert";
import { UploadDialog } from "../components/invoices/UploadDialog";
import { invoiceColumns } from "../components/invoices/columns";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { SearchField } from "../components/ui/SearchField";
import { Select } from "../components/ui/Select";
import { Skeleton, SkeletonRow } from "../components/ui/Skeleton";
import { Tabs, tabId } from "../components/ui/Tabs";

const LABELS: Record<InvoiceTab, string> = {
  "to-review": "To review",
  tax: "Tax invoices",
  proforma: "Proforma",
  all: "All",
};

const asTab = (v: string | null): InvoiceTab => TABS.find((t) => t === v) ?? "to-review";
const asPeriod = (v: string | null): Period => PERIODS.find((p) => p.value === v)?.value ?? "";

function Empty({ filtered, tab, none }: { filtered: boolean; tab: InvoiceTab; none: boolean }): ReactElement {
  if (none) {
    return (
      <EmptyState
        icon="invoices"
        title="No invoices yet"
        text="Invoices sent to the spare parts mailbox appear here within 15 minutes."
      />
    );
  }
  if (filtered)
    return (
      <EmptyState icon="search" title="No invoices match" text="Try another search, supplier or period." />
    );
  if (tab === "to-review")
    return (
      <EmptyState icon="check" title="Nothing to review" text="New invoices show here when they arrive." />
    );
  return (
    <EmptyState
      icon="invoices"
      title={`No ${LABELS[tab].toLowerCase()}`}
      text="They show here when they arrive."
    />
  );
}

export function InvoicesPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const [search, change] = useUrlParams();
  const filters: InvoiceFilters = {
    tab: asTab(search.get("tab")),
    q: search.get("q") ?? "",
    supplier: search.get("supplier") ?? "",
    period: asPeriod(search.get("period")),
  };
  const [text, setText] = useSearchText(filters.q, (q) => change({ q }));
  const [uploading, setUploading] = useState(() => search.get("upload") === "1");
  const query = useQuery({ ...invoicesOptions(filters), placeholderData: keepPreviousData });
  const client = useQueryClient();
  const toast = useToast();
  const [mailError, setMailError] = useState<string | null>(null);
  const check = useMutation({
    mutationFn: checkMailbox,
    onSuccess: (r) => {
      setMailError(null);
      toast(r.message);
    },
    onError: (e) => setMailError(e.message),
    onSettled: () => client.invalidateQueries({ queryKey: INVOICES_KEY }),
  });
  const data = query.data;
  const rows = data?.items ?? [];
  const canApply = auth.status === "signedIn" && auth.user.role === "admin";
  const filtered = Boolean(filters.q || filters.supplier || filters.period);

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="m-0 t-title text-(--text-primary)">Invoices</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">
            Read automatically from the spare parts mailbox. Tax and proforma invoices are kept apart.
          </p>
        </div>
        <Button variant="secondary" icon="upload" onClick={() => setUploading(true)}>
          Upload invoice
        </Button>
      </header>

      <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
        {data ? (
          <MailboxAlert
            mailbox={data.mailbox}
            checking={check.isPending}
            onCheck={() => check.mutate()}
          />
        ) : (
          <Skeleton className="h-12 w-full rounded-(--radius-lg)" />
        )}
      </div>
      {mailError ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={mailError} />
        </div>
      ) : null}
      {query.isError && !data ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}

      <div className="mt-6">
        <Tabs
          id="invoices"
          label="Invoice lists"
          value={filters.tab}
          onChange={(tab) => change({ tab: tab === "to-review" ? null : tab })}
          tabs={TABS.map((t) => ({ value: t, label: LABELS[t], count: data?.totals[t] }))}
        />
      </div>

      <Card as="section" aria-busy={query.isPending} className="mt-3 overflow-hidden">
        <div role="tabpanel" id="invoices-panel" aria-labelledby={tabId("invoices", filters.tab)}>
          <div className="flex flex-wrap items-end gap-3 border-b border-(--border-subtle) p-4">
            <SearchField
              label="Search supplier or invoice no"
              placeholder="Search supplier or invoice no"
              value={text}
              onChange={setText}
            />
            <Select
              label="Supplier"
              className="[&>label]:sr-only min-w-44"
              value={filters.supplier}
              placeholder="All suppliers"
              options={(data?.suppliers ?? []).map((s) => ({ value: s, label: s }))}
              onChange={(supplier) => change({ supplier })}
            />
            <Select
              label="Period"
              className="[&>label]:sr-only min-w-40"
              value={filters.period}
              options={PERIODS}
              onChange={(period) => change({ period })}
            />
          </div>

          {query.isPending ? (
            <ul className="m-0 list-none p-0" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <SkeletonRow key={i} />
              ))}
            </ul>
          ) : null}
          {data && rows.length === 0 ? (
            <Empty filtered={filtered} tab={filters.tab} none={data.totals.all === 0} />
          ) : null}
          {rows.length > 0 ? (
            <DataTable
              cards
              caption={LABELS[filters.tab]}
              columns={invoiceColumns(canApply, (r) => navigate(`/invoices/${encodeURIComponent(r.id)}`))}
              rows={rows}
              rowKey={(r) => r.id}
            />
          ) : null}
          <p aria-live="polite" className="sr-only">
            {data ? `${rows.length} ${rows.length === 1 ? "invoice" : "invoices"}` : ""}
          </p>
        </div>
      </Card>

      {uploading ? <UploadDialog open onClose={() => setUploading(false)} /> : null}
    </main>
  );
}
