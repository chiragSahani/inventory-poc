import { useMemo, useState, type ReactElement } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCountQueue } from "../hooks/useCountQueue";
import { useCountSave } from "../hooks/useCountSave";
import { useAuth } from "../lib/auth";
import { HttpError } from "../lib/http";
import { invalidateStock } from "../lib/invalidate";
import { formatDate } from "../lib/format";
import { COUNTS_KEY, STATUS_LABEL, approveCount, cancelCount, countOptions, fetchCountCsv, finishCount, flushMessage, isOfflineError, reopenCount, type CountLine } from "../lib/stockCounts";
import { CountingPanel } from "../components/stockCount/CountingPanel";
import { LineList } from "../components/stockCount/LineList";
import { ReviewTable } from "../components/stockCount/ReviewTable";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Dialog } from "../components/ui/Dialog";
import { Icon } from "../components/ui/Icon";
import { Meter } from "../components/ui/Meter";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Skeleton } from "../components/ui/Skeleton";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8";
type Show = "todo" | "done" | "all";
type Ask = "approve" | "cancel" | null;

function Back(): ReactElement {
  return (
    <Link to="/stock-counts" className="inline-flex min-h-(--control-md) items-center gap-1 t-body-medium text-(--text-brand) no-underline">
      <Icon name="arrowLeft" size={16} />
      Stock count
    </Link>
  );
}

export function StockCountPage(): ReactElement {
  const { id = "" } = useParams();
  const auth = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const query = useQuery(countOptions(id));
  const sync = useCountSave(id);
  const queue = useCountQueue((r) => toast(flushMessage(r)));
  const queued = queue.actions.filter((a) => a.kind !== "create" && a.countId === id);
  const [sku, setSku] = useState<string | null>(null);
  const [bin, setBin] = useState<string | null>(null);
  const [show, setShow] = useState<Show>("todo");
  const [revealed, setRevealed] = useState<CountLine | null>(null);
  const [saving, setSaving] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const count = query.data;
  const manage = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");
  const waiting = useMemo(() => new Set(sync.waiting.map((w) => w.sku)), [sync.waiting]);

  const act = useMutation<"sent" | "queued", Error, "finish" | "reopen" | "approve" | "cancel">({
    mutationFn: async (what) => {
      const later = (): "queued" => {
        if (what !== "finish" && what !== "approve") throw new Error("You are offline. Try again when you are back online.");
        queue.enqueue({ kind: what, countId: id, label: `${what === "finish" ? "Finish" : "Approve"} ${count?.name ?? id}` });
        return "queued";
      };
      if (!navigator.onLine) return later();
      try {
        await { finish: finishCount, reopen: reopenCount, approve: approveCount, cancel: cancelCount }[what](id);
        return "sent";
      } catch (e) {
        if (isOfflineError(e)) return later();
        throw e;
      }
    },
    onSuccess: (result, what) => {
      toast(
        result === "queued"
          ? "You are offline. This is sent when you are back online."
          : { finish: "Counting finished. Check the differences.", reopen: "Back to counting.", approve: "Stock updated from the count.", cancel: "Count cancelled." }[what],
      );
      setAsk(null);
      setProblem(null);
    },
    onError: (e) => setProblem(e.message),
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: COUNTS_KEY }), invalidateStock(client)]),
  });

  if (query.isError) {
    const missing = query.error instanceof HttpError && query.error.status === 404;
    return (
      <main id="main" tabIndex={-1} className={MAIN}>
        <Back />
        <h1 className="m-0 mt-2 t-h1">{missing ? "Count not found" : "Couldn't load this count"}</h1>
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={missing ? "We can't find that stock count." : query.error.message} onRetry={missing ? undefined : () => void query.refetch()} />
        </div>
      </main>
    );
  }
  if (!count) {
    return (
      <main id="main" tabIndex={-1} aria-busy="true" className={MAIN}>
        <Back />
        <h1 className="sr-only">Loading count</h1>
        <Skeleton className="mt-3 h-9 w-64" />
        <Skeleton className="mt-6 h-64 w-full" />
      </main>
    );
  }

  const open = count.status === "open";
  const has = (kind: "finish" | "approve"): boolean => queued.some((a) => a.kind === kind);
  const inBin = (l: CountLine): boolean => !bin || [l.rack, l.bin].some((x) => x?.toLowerCase() === bin.toLowerCase());
  const wanted = { all: () => true, todo: (l: CountLine) => l.counted === null || waiting.has(l.sku), done: (l: CountLine) => l.counted !== null }[show];
  const shown = count.lines.filter(inBin).filter(wanted);
  const selected = count.lines.find((l) => l.sku === sku) ?? null;

  const scan = (code: string): "part" | "bin" | "unknown" => {
    const part = count.lines.find((l) => l.sku.toLowerCase() === code.toLowerCase());
    if (part) {
      setSku(part.sku);
      setRevealed(null);
      return "part";
    }
    if (count.lines.some((l) => [l.rack, l.bin].some((x) => x?.toLowerCase() === code.toLowerCase()))) {
      setBin(code.toUpperCase());
      setSku(null);
      return "bin";
    }
    return "unknown";
  };

  const saveCount = async (counted: number): Promise<void> => {
    if (!selected) return;
    setSaving(true);
    try {
      const out = await sync.save(selected.sku, counted);
      setRevealed(out.line ?? null);
    } catch {
      // The error is shown by the panel.
    } finally {
      setSaving(false);
    }
  };

  const csv = (): void => {
    void fetchCountCsv(id).then((blob) => {
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url, download: `${id}.csv` });
      a.click();
      URL.revokeObjectURL(url);
    }, (e: unknown) => setProblem(e instanceof Error ? e.message : "Couldn't make the file."));
  };

  return (
    <main id="main" tabIndex={-1} className={MAIN}>
      <Back />
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 flex flex-wrap items-center gap-3 t-h1 text-(--text-primary)">
            {count.name}
            <Badge tone={{ approved: "success", cancelled: "neutral", open: "info", review: "info" }[count.status] as "success" | "neutral" | "info"}>{STATUS_LABEL[count.status]}</Badge>
          </h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">
            {count.status === "approved" && count.approvedAt ? `Approved ${formatDate(count.approvedAt)}. ` : ""}
            {`${count.countedCount} of ${count.lineCount} parts counted`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open && !has("finish") ? <Button icon="check" onClick={() => act.mutate("finish")} loading={act.isPending}>Finish counting</Button> : null}
          {manage && count.status === "review" ? <Button variant="secondary" onClick={() => act.mutate("reopen")}>Back to counting</Button> : null}
          {manage && !has("approve") && (open || count.status === "review") && count.countedCount > 0 ? <Button onClick={() => setAsk("approve")}>Approve changes</Button> : null}
          {manage && count.countedCount > 0 && count.status !== "cancelled" ? <Button variant="secondary" icon="download" onClick={csv}>Export CSV</Button> : null}
          {manage && (open || count.status === "review") ? <Button variant="tertiary" onClick={() => setAsk("cancel")}>Cancel count</Button> : null}
        </div>
      </header>
      <div className="mt-4 max-w-md">
        <Meter value={count.countedCount} max={count.lineCount} label={`${count.countedCount} of ${count.lineCount} parts counted`} tone="brand" />
      </div>
      {queued.length > 0 ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare tone="info" message={`Waiting to send: ${queued.map((a) => a.label).join(", ")}. It is sent when you are back online, after any counts saved here.`} />
        </div>
      ) : null}
      {problem ? <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)"><Alert bare message={problem} /></div> : null}

      {open ? (
        <div className="mt-6 grid items-start gap-6 min-[1100px]:grid-cols-[minmax(0,440px)_1fr]">
          <CountingPanel lines={count.lines} selected={selected} bin={bin} waiting={waiting} error={sync.error} saving={saving} onScan={scan} onClearBin={() => setBin(null)} onSave={saveCount} revealed={revealed} />
          <Card as="section" aria-label="Parts to count" className="overflow-hidden">
            <div className="border-b border-(--border-subtle) p-4">
              <SegmentedControl
                label="Show"
                value={show}
                onChange={setShow}
                options={[
                  { value: "todo", label: "To count", count: count.lines.filter(inBin).filter((l) => l.counted === null).length },
                  { value: "done", label: "Counted", count: count.lines.filter(inBin).filter((l) => l.counted !== null).length },
                  { value: "all", label: "All" },
                ]}
              />
            </div>
            <LineList lines={shown} selectedSku={sku} waiting={waiting} onPick={(s) => { setSku(s); setRevealed(null); }} />
          </Card>
        </div>
      ) : (
        <div className="mt-6">
          <ReviewTable count={count} />
        </div>
      )}

      <Dialog open={ask === "approve"} onClose={() => setAsk(null)} title="Update the stock from this count?">
        <div className="mt-2 grid gap-4">
          {!navigator.onLine ? <Alert bare tone="info" message="You are offline. This is sent when you are back online." /> : null}
          <p className="m-0 t-body text-(--text-secondary)">Each difference is added to the stock record as a "Stock count" change. Parts that were not counted stay as they are. This can't be undone.</p>
          {problem ? <Alert bare message={problem} /> : null}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAsk(null)}>Not yet</Button>
            <Button loading={act.isPending} onClick={() => act.mutate("approve")}>Update stock</Button>
          </div>
        </div>
      </Dialog>
      <Dialog open={ask === "cancel"} onClose={() => setAsk(null)} title="Cancel this count?">
        <div className="mt-2 grid gap-4">
          <p className="m-0 t-body text-(--text-secondary)">Nothing is changed in the stock. The count stays in the list as cancelled.</p>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAsk(null)}>Keep it</Button>
            <Button variant="destructive" loading={act.isPending} onClick={() => act.mutate("cancel")}>Cancel count</Button>
          </div>
        </div>
      </Dialog>
    </main>
  );
}
