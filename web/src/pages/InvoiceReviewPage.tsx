import { useEffect, useState, type ReactElement } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { canSeeMoney, useAuth } from "../lib/auth";
import { invalidateStock } from "../lib/invalidate";
import { formatDate, formatNumber, formatRupees } from "../lib/format";
import {
  INVOICES_KEY,
  TYPE_LABEL,
  applyInvoice,
  invoiceFile,
  invoiceOptions,
  partOptionsQuery,
  type InvoiceDetail,
  type InvoiceLine,
} from "../lib/invoices";
import { useToast } from "../components/Toast";
import { LinesEditor } from "../components/invoices/LinesEditor";
import { ReaderBar } from "../components/invoices/ReaderBar";
import { StatusBadge } from "../components/invoices/badges";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import { Skeleton } from "../components/ui/Skeleton";

function useFileUrl(invoice: InvoiceDetail | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const id = invoice?.file && canSeeMoney() ? invoice.id : null;
  useEffect(() => {
    if (!id) return;
    let made: string | null = null;
    invoiceFile(id)
      .then((blob) => {
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => setUrl(null));
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url;
}

function Original({ invoice }: { invoice: InvoiceDetail }): ReactElement {
  const url = useFileUrl(invoice);
  const name = `Invoice ${invoice.number} from ${invoice.supplier}`;
  let body: ReactElement;
  if (!invoice.file)
    body = (
      <p className="m-0 t-body text-(--text-secondary)">
        The original file isn't available for this invoice.
      </p>
    );
  // The scan shows prices, so only the owner sees it.
  else if (!canSeeMoney())
    body = (
      <p className="m-0 t-body text-(--text-secondary)">
        Only the owner can open the original file.
      </p>
    );
  else if (!url) body = <Skeleton className="h-[60vh] w-full" />;
  else if (invoice.file.type === "application/pdf")
    body = <iframe title={name} src={url} className="h-[70vh] w-full rounded-(--radius-md) border-0" />;
  else body = <img src={url} alt={name} className="block h-auto w-full rounded-(--radius-md)" />;
  return <Panel title="Original invoice" content={<div className="px-5 pt-2 pb-5">{body}</div>} />;
}

type LineRow = InvoiceDetail["lines"][number] & { i: number };

const MONEY_COLUMNS = new Set(["rate", "gst", "total"]);
const dropMoney = <T,>(cols: Column<T>[]): Column<T>[] => (canSeeMoney() ? cols : cols.filter((c) => !MONEY_COLUMNS.has(c.id)));

function ReadOnlyLines({
  invoice,
  names,
}: {
  invoice: InvoiceDetail;
  names: Map<string, string>;
}): ReactElement {
  const num = (v: number): ReactElement => <span className="tabular t-body">{formatRupees(v)}</span>;
  return (
    <Panel
      title="Lines"
      count={invoice.lines.length}
      content={
        <>
          {invoice.flags.length > 0 ? (
            <ul aria-label="Things to check" className="m-0 mx-5 mb-3 grid list-none gap-1 p-0">
              {invoice.flags.map((f) => (
                <li key={f.message} className="t-body text-(--warning-fg)">
                  {f.message}
                </li>
              ))}
            </ul>
          ) : null}
          <DataTable
            cards
            caption="Invoice lines"
            rows={invoice.lines.map((l, i) => ({ ...l, i }))}
            rowKey={(l) => String(l.i)}
            columns={dropMoney<LineRow>([
              {
                id: "description",
                header: "Description",
                rowHeader: true,
                cell: (l) => (
                  <>
                    <span className="t-body">{l.description}</span>
                    {l.hsn ? <span className="block t-caption text-(--text-secondary)">{`HSN ${l.hsn}`}</span> : null}
                  </>
                ),
              },
              {
                id: "part",
                header: "Part",
                cell: (l) => (
                  <span className="t-body">
                    {l.partId ? (names.get(l.partId) ?? l.partId) : "—"}
                    {l.partId && l.confidence != null ? <span className="block t-caption text-(--text-secondary)">{`Matched ${l.confidence}%`}</span> : null}
                  </span>
                ),
              },
              { id: "qty", header: "Qty", align: "right", cell: (l) => <span className="tabular">{formatNumber(l.qty)}</span> },
              { id: "rate", header: "Rate", align: "right", cell: (l) => <span className="tabular">{l.rate == null ? "—" : formatRupees(l.rate)}</span> },
              { id: "gst", header: "GST", align: "right", cell: (l) => <span className="tabular t-body">{l.gstRate == null ? "—" : `${l.gstRate}%`}</span> },
              {
                id: "total",
                header: "Total",
                align: "right",
                cell: (l) => (
                  <>
                    {num(l.total ?? 0)}
                    <span className="block t-caption text-(--text-secondary)">{`${formatRupees(l.taxable ?? 0)} before GST`}</span>
                  </>
                ),
              },
            ])}
          />
          {invoice.totals && canSeeMoney() ? (
          <dl className="m-0 ml-auto grid max-w-xs gap-1 border-t border-(--border-subtle) p-5">
            <div className="flex justify-between t-body">
              <dt className="text-(--text-secondary)">GST</dt>
              <dd className="tabular m-0">{formatRupees(invoice.totals.gst)}</dd>
            </div>
            <div className="flex justify-between t-h3">
              <dt>Invoice total</dt>
              <dd className="tabular m-0">{formatRupees(invoice.totals.total)}</dd>
            </div>
          </dl>
          ) : null}
        </>
      }
    />
  );
}

export function InvoiceReviewPage(): ReactElement {
  const { id = "" } = useParams();
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const query = useQuery(invoiceOptions(id));
  const parts = useQuery(partOptionsQuery());
  const apply = useMutation({
    mutationFn: (body: { lines: InvoiceLine[]; replaces?: string; poIds?: string[] }) => applyInvoice(id, body),
    meta: { inlineError: true },
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: INVOICES_KEY });
      void invalidateStock(client);
      toast(result.message);
      navigate("/invoices");
    },
  });
  const invoice = query.data;
  const editable =
    auth.status === "signedIn" && auth.user.role === "admin" && invoice?.status === "to-review";
  const names = new Map((parts.data?.items ?? []).map((p) => [p.id, p.name]));

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8"
    >
      <Link
        to="/invoices"
        className="inline-flex min-h-(--control-md) items-center gap-1 t-body-medium text-(--text-brand) no-underline"
      >
        <Icon name="arrowLeft" size={16} />
        Invoices
      </Link>
      <header className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="m-0 t-h1 text-(--text-primary)">
          {invoice ? `Invoice ${invoice.number}` : "Invoice"}
        </h1>
        {invoice ? <StatusBadge status={invoice.status} /> : null}
      </header>
      {invoice ? (
        <p className="m-0 mt-1 t-body text-(--text-secondary)">
          {invoice.supplier} · {TYPE_LABEL[invoice.type]} · Received {formatDate(invoice.receivedAt)}
          {invoice.poIds.map((po) => (
            <span key={po}>
              {" · "}
              <Link to={`/purchase-orders/${encodeURIComponent(po)}`} className="font-semibold text-(--text-brand) no-underline hover:underline">
                {`Order ${po}`}
              </Link>
            </span>
          ))}
        </p>
      ) : null}

      {query.isError ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}
      {invoice?.replacedBy ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert
            bare
            tone="info"
            message={`Replaced by tax invoice ${invoice.replacedBy.number}.`}
            actions={
              <Link
                to={`/invoices/${encodeURIComponent(invoice.replacedBy.id)}`}
                className="t-body-medium text-(--info-fg)"
              >
                View tax invoice
              </Link>
            }
          />
        </div>
      ) : null}

      {query.isPending ? (
        <div className="mt-8 grid gap-6 min-[900px]:grid-cols-2" aria-busy="true">
          <Card className="p-5">
            <Skeleton className="h-[50vh] w-full" />
          </Card>
          <Card className="p-5">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-4 h-40 w-full" />
          </Card>
        </div>
      ) : null}
      {invoice ? (
        <div className="mt-8 grid items-start gap-6 min-[900px]:grid-cols-2">
          <div className="min-[900px]:sticky min-[900px]:top-20">
            <Original invoice={invoice} />
          </div>
          {editable ? (
            <div className="grid gap-4">
              <ReaderBar invoice={invoice} />
              <Panel
                title="Lines"
                content={
                  <LinesEditor
                    key={invoice.autoRead?.at ?? "typed"}
                    invoice={invoice}
                    parts={parts.data?.items ?? []}
                    saving={apply.isPending}
                    error={apply.isError ? apply.error.message : null}
                    onSave={(body) => apply.mutate(body)}
                  />
                }
              />
            </div>
          ) : (
            <ReadOnlyLines invoice={invoice} names={names} />
          )}
        </div>
      ) : null}
    </main>
  );
}
