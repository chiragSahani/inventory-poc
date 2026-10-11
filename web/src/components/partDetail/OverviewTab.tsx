import { Suspense, useState, type ReactElement, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { INSIGHTS_KEY, acceptSuggestedReorder, partHistoryOptions, type PartInsight } from "../../lib/insights";
import { canSeeMoney } from "../../lib/auth";
import { formatDate, formatNumber, formatRupees } from "../../lib/format";
import { reorderAt, type Part } from "../../lib/parts";
import { ChartCard, ChartSkeleton } from "../charts/ChartCard";
import { BarSeriesChart, LineSeriesChart } from "../charts/lazy";
import { CoverNote } from "../dashboard/CoverNote";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { BarcodeLabel } from "../ui/BarcodeLabel";
import { Card } from "../ui/Card";
import { getLabelSize } from "../../lib/labelSize";
import { EmptyState } from "../ui/EmptyState";
import { Skeleton } from "../ui/Skeleton";
import { useImageUrl } from "../partForm/ImagesCard";

const dateLabel = (iso: string): string => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function Fact({ label, value, hint }: { label: string; value: ReactNode; hint?: string }): ReactElement {
  return (
    <div className="min-w-0">
      <dt className="t-small-medium text-(--text-secondary)">{label}</dt>
      <dd className="m-0 mt-1">
        <span className="t-display block">{value}</span>
        {hint ? <span className="block t-caption text-(--text-secondary)">{hint}</span> : null}
      </dd>
    </div>
  );
}

export function StockCard({ part, insight }: { part: Part; insight: PartInsight | undefined }): ReactElement {
  return (
    <Card as="section" aria-labelledby="stock-title" className="p-5">
      <h2 id="stock-title" className="m-0 t-h3">
        Stock
      </h2>
      <dl className="m-0 mt-4 grid grid-cols-2 gap-4 min-[600px]:grid-cols-4">
        <Fact label="On hand" value={formatNumber(part.onHand)} />
        <Fact label="On order" value={insight ? formatNumber(insight.onOrder) : "—"} hint={insight && insight.onOrder > 0 ? "Not received yet" : undefined} />
        <Fact label="Reserved" value={insight ? formatNumber(insight.reserved) : "—"} hint={insight && insight.reserved > 0 ? "In requests waiting" : undefined} />
        <Fact label="Available" value={insight ? formatNumber(insight.available) : formatNumber(part.onHand)} />
      </dl>
      {canSeeMoney() && insight?.avgCost && insight.stockValue !== undefined ? (
        <p className="m-0 mt-4 border-t border-(--border-subtle) pt-3 t-body text-(--text-secondary)">
          Worth {formatRupees(insight.stockValue)} at an average cost of {formatRupees(insight.avgCost)}.
        </p>
      ) : null}
    </Card>
  );
}

const CLASS_TEXT = { A: "A part: among the top 80% of what is spent", B: "B part: the middle 15% of what is spent", C: "C part: the last 5% of what is spent" } as const;
const MOVE_TEXT = { fast: "Fast mover: used steadily", slow: "Slow mover: used now and then", dead: "Not moving: nothing issued for a long time" } as const;
const MOVE_BADGE = { fast: "Fast mover", slow: "Slow mover", dead: "Not moving" } as const;
const LEAD_TEXT = { learned: "learned from recent deliveries", part: "set on the part", default: "a standard guess" } as const;

export function ReorderCard({ part, insight, canAccept, missing }: { part: Part; insight: PartInsight | undefined; canAccept: boolean; missing: boolean }): ReactElement {
  const toast = useToast();
  const client = useQueryClient();
  const accept = useMutation({
    mutationFn: () => acceptSuggestedReorder(part.sku),
    onSuccess: (r) => {
      toast(`Reorder level set to ${r.reorderPoint.effective}`);
      void client.invalidateQueries({ queryKey: INSIGHTS_KEY });
      void client.invalidateQueries({ queryKey: ["parts"] });
    },
  });
  if (!insight) {
    return (
      <Card as="section" aria-labelledby="reorder-title" className="p-5">
        <h2 id="reorder-title" className="m-0 t-h3">
          Reorder
        </h2>
        {missing ? (
          <p className="m-0 mt-3 t-body text-(--text-secondary)">Usage figures appear after tonight's update, once this part has been issued.</p>
        ) : (
          <Skeleton className="mt-4 h-24 w-full" />
        )}
      </Card>
    );
  }
  const { reorderPoint: rp } = insight;
  const differs = rp.suggested > 0 && rp.manual !== rp.suggested;
  return (
    <Card as="section" aria-labelledby="reorder-title" className="p-5">
      <h2 id="reorder-title" className="m-0 t-h3">
        Reorder
      </h2>
      {accept.isError ? <Alert bare message={accept.error.message} /> : null}
      <dl className="m-0 mt-4 grid grid-cols-2 gap-4">
        <Fact label="Your level" value={rp.manual ?? reorderAt(part)} hint="Order when stock reaches this" />
        <Fact label="Suggested" value={rp.suggested} hint={insight.reasons.reorderPoint} />
      </dl>
      {differs && canAccept ? (
        <Button variant="secondary" size="sm" className="mt-4" loading={accept.isPending} onClick={() => accept.mutate()}>
          Accept suggested level
        </Button>
      ) : null}
      {differs && !canAccept ? <p className="m-0 mt-3 t-caption text-(--text-secondary)">Your level stays until the owner or a manager accepts the suggestion.</p> : null}
      <dl className="m-0 mt-4 grid gap-3 border-t border-(--border-subtle) pt-4 t-body">
        <div className="flex justify-between gap-3">
          <dt className="text-(--text-secondary)">Days of cover</dt>
          <dd className="m-0 text-right">{insight.daysOfCover === null ? "Not used lately" : <CoverNote days={insight.daysOfCover} reason={insight.reasons.cover} />}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-(--text-secondary)">Delivery time</dt>
          <dd className="m-0 text-right">
            {insight.leadTimeDays} days <span className="text-(--text-secondary)">({LEAD_TEXT[insight.leadTimeSource]})</span>
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-(--text-secondary)">Spare for busy days</dt>
          <dd className="m-0 tabular">{insight.safetyStock}</dd>
        </div>
        {insight.suggestedOrderQty > 0 ? (
          <div className="flex justify-between gap-3">
            <dt className="text-(--text-secondary)">Suggested order</dt>
            <dd className="m-0 tabular">{formatNumber(insight.suggestedOrderQty)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-(--border-subtle) pt-4">
        <Badge tone={insight.abc === "A" ? "brand" : "neutral"}>{`Class ${insight.abc}`}</Badge>
        <Badge tone={insight.movementClass === "dead" ? "warning" : "neutral"}>{MOVE_BADGE[insight.movementClass]}</Badge>
      </div>
      <p className="m-0 mt-3 t-caption text-(--text-secondary)">
        {CLASS_TEXT[insight.abc]}. {MOVE_TEXT[insight.movementClass]}.
      </p>
    </Card>
  );
}

export function LevelCard({ sku, level }: { sku: string; level: number }): ReactElement {
  const history = useQuery(partHistoryOptions(sku));
  const levels = history.data?.levels ?? [];
  const low = levels.reduce((m, l) => Math.min(m, l.onHand), levels[0]?.onHand ?? 0);
  return (
    <ChartCard
      title="Stock level, last 90 days"
      summary={levels.length ? `On hand went from ${levels[0]?.onHand} to ${levels.at(-1)?.onHand}, lowest ${low}. The reorder level is ${level}.` : "No history yet."}
      table={{ columns: ["Day", "On hand"], rows: levels.filter((_, i) => i % 3 === 2 || i === levels.length - 1).map((l) => [dateLabel(l.date), formatNumber(l.onHand)]) }}
      loading={history.isPending}
      height={240}
    >
      <Suspense fallback={<ChartSkeleton height={240} />}>
        <LineSeriesChart data={levels.map((l) => ({ label: dateLabel(l.date), value: l.onHand }))} seriesLabel="On hand" reference={level > 0 ? { value: level, label: `Reorder at ${level}` } : undefined} />
      </Suspense>
    </ChartCard>
  );
}

export function MechanicCard({ sku }: { sku: string }): ReactElement {
  const history = useQuery(partHistoryOptions(sku));
  const rows = history.data?.usageByMechanic ?? [];
  return (
    <ChartCard
      title="Who used it, last 90 days"
      summary={rows.length ? `${rows[0]?.name} used the most, ${rows[0]?.units} units.` : "Nobody has been issued this part."}
      table={{ columns: ["Customer", "Units"], rows: rows.map((r) => [r.name, formatNumber(r.units)]) }}
      loading={history.isPending}
      height={200}
    >
      {rows.length === 0 ? (
        <EmptyState icon="chart" title="No issues yet" text="Once this part is issued, you'll see who it went to." />
      ) : (
        <Suspense fallback={<ChartSkeleton height={200} />}>
          <BarSeriesChart data={rows.map((r) => ({ label: r.name, current: r.units }))} currentLabel="Units" format={formatNumber} tick={formatNumber} height={200} />
        </Suspense>
      )}
    </ChartCard>
  );
}

interface CodeCardProps {
  part: Part;
  canPrint: boolean;
  onPrint: () => void;
}

export function CodeCard({ part, canPrint, onPrint }: CodeCardProps): ReactElement {
  return (
    <Card as="section" aria-labelledby="code-title" className="p-5">
      <h2 id="code-title" className="m-0 t-h3">
        Label
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="rounded-(--radius-lg) border border-(--border-subtle) p-2">
          <BarcodeLabel code={part.sku} name={part.name} size={getLabelSize().key} />
        </div>
        <div className="grid min-w-0 gap-2">
          <p className="m-0 max-w-56 t-caption text-(--text-secondary)">This is the label that prints. Stick it on the bin: scanning it opens this part.</p>
          <p className="m-0 t-caption text-(--text-secondary)">{part.printedAt ? `Printed ${formatDate(part.printedAt)}` : "Not printed yet"}</p>
          {canPrint ? (
            <Button variant="secondary" icon="printer" className="justify-self-start" onClick={onPrint}>
              Print label
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

const TRACKING_TEXT = { bulk: "One QR on the bin", serial: "QR on every piece" } as const;

export function DetailsCard({ part }: { part: Part }): ReactElement {
  const rows: [string, string | number | null | undefined][] = [
    ["Brand", part.brand],
    ["Category", [part.category, part.subCategory].filter(Boolean).join(" › ")],
    ["Machine", part.machine],
    ["Fits", part.compatible?.join(", ")],
    ["HSN / GST", part.hsn || part.gstRate != null ? [part.hsn, part.gstRate == null ? null : `${part.gstRate}%`].filter(Boolean).join(" · ") : null],
    ["Unit", part.unit ? `${part.unit}${part.packSize ? `, pack of ${part.packSize}` : ""}` : null],
    ["Most to keep", part.maxStock],
    ["Location", [part.rack, part.bin].filter(Boolean).join(" · ")],
    ["Supplier part no.", part.supplierPartNo],
    ["Smallest order", part.moq],
    ["Lead time", part.leadDays == null ? null : `${part.leadDays} days`],
    ["Expected life", part.lifeDays == null ? null : `${part.lifeDays} days`],
    ["Criticality", part.criticality],
    ["Tracking", part.tracking ? TRACKING_TEXT[part.tracking] : null],
    ["Price", canSeeMoney() && part.price != null ? formatRupees(part.price) : null],
  ];
  const shown = rows.filter((r): r is [string, string | number] => r[1] !== null && r[1] !== undefined && r[1] !== "");
  return (
    <Card as="section" aria-labelledby="details-title" className="p-5">
      <h2 id="details-title" className="m-0 t-h3">
        Details
      </h2>
      <dl className="m-0 mt-3 grid">
        {shown.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-(--border-subtle) py-2.5 last:border-b-0">
            <dt className="t-body text-(--text-secondary)">{k}</dt>
            <dd className="m-0 text-right t-body font-medium">{v}</dd>
          </div>
        ))}
        {shown.length === 0 ? <p className="m-0 t-body text-(--text-secondary)">No details added yet. Use Edit to add them.</p> : null}
      </dl>
    </Card>
  );
}

function Picture({ id, n, active, onPick }: { id: string; n: number; active: boolean; onPick: () => void }): ReactElement {
  const src = useImageUrl(id);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={`Show picture ${n}`}
      aria-pressed={active}
      className={`size-16 cursor-pointer overflow-hidden rounded-(--radius-md) border-2 bg-(--bg-sunken) p-0 ${active ? "border-(--text-brand)" : "border-transparent"}`}
    >
      {src ? <img src={src} alt="" className="size-full object-cover" /> : <Skeleton className="size-full" />}
    </button>
  );
}

export function ImagesCard({ part }: { part: Part }): ReactElement | null {
  const ids = part.imageIds ?? [];
  const [at, setAt] = useState(0);
  const main = useImageUrl(ids[at] ?? "");
  if (ids.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="pictures-title" className="p-5">
      <h2 id="pictures-title" className="m-0 t-h3">
        Pictures
      </h2>
      <div className="mt-3 grid aspect-4/3 place-items-center overflow-hidden rounded-(--radius-lg) bg-(--bg-sunken)">
        {main ? <img src={main} alt={`${part.name}, picture ${at + 1} of ${ids.length}`} className="size-full object-contain" /> : <Skeleton className="size-full" />}
      </div>
      {ids.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {ids.map((id, i) => (
            <Picture key={id} id={id} n={i + 1} active={i === at} onPick={() => setAt(i)} />
          ))}
        </div>
      ) : null}
    </Card>
  );
}
