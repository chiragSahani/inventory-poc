import { useState, type ReactElement } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import { HttpError, openPdfTab, showPdf } from "../lib/http";
import { partInsightOptions } from "../lib/insights";
import { canManage, canPrint, fetchLabel, partOptions, reorderAt, type Part } from "../lib/parts";
import { useToast } from "../components/Toast";
import { PartFormSheet } from "../components/parts/PartFormSheet";
import {
  CodeCard,
  DetailsCard,
  LevelCard,
  MechanicCard,
  ReorderCard,
  StockCard,
} from "../components/partDetail/OverviewTab";
import { MovementsTab, PurchasesTab, RequestsTab, SuppliersTab } from "../components/partDetail/tables";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Skeleton } from "../components/ui/Skeleton";
import { StockBadge } from "../components/ui/StockBadge";
import { Tabs, tabId } from "../components/ui/Tabs";

type TabKey = "overview" | "movements" | "requests" | "purchases" | "suppliers";

const LABELS: Record<TabKey, string> = {
  overview: "Overview",
  movements: "Movements",
  requests: "Requests",
  purchases: "Purchase history",
  suppliers: "Suppliers",
};

function BackLink(): ReactElement {
  return (
    <Link
      to="/parts"
      className="inline-flex min-h-(--control-md) items-center gap-1 t-callout font-semibold text-(--text-brand) no-underline"
    >
      <Icon name="arrowLeft" size={16} />
      Back to parts
    </Link>
  );
}

export function PartDetailPage(): ReactElement {
  const { sku = "" } = useParams();
  const auth = useAuth();
  const toast = useToast();
  const justAdded = (useLocation().state as { justAdded?: boolean } | null)?.justAdded === true;
  const [search, change] = useUrlParams();
  const [editing, setEditing] = useState(search.get("edit") === "1");
  const [problem, setProblem] = useState<string | null>(null);
  const query = useQuery(partOptions(sku));
  const insightQuery = useQuery(partInsightOptions(sku));
  const part = query.data as Part | undefined;
  const insight = insightQuery.data;
  const role = auth.status === "signedIn" ? auth.user.role : null;
  const manage = role !== null && canManage(role);
  const tabs = (
    ["overview", "movements", ...(manage ? ["requests"] : []), "purchases", "suppliers"] as TabKey[]
  ).map((t) => ({ value: t, label: LABELS[t] }));
  const asked = search.get("tab");
  const tab: TabKey = tabs.find((t) => t.value === asked)?.value ?? "overview";
  const page = Math.max(1, Number(search.get("page")) || 1);

  const printLabel = (): void => {
    setProblem(null);
    showPdf(openPdfTab(), () => fetchLabel(sku)).catch((err: unknown) =>
      setProblem(err instanceof HttpError ? err.message : "Could not make the label."),
    );
  };

  if (query.isPending) {
    return (
      <main
        id="main"
        tabIndex={-1}
        aria-busy="true"
        className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8"
      >
        <BackLink />
        <h1 className="sr-only">Loading part</h1>
        <Skeleton className="mt-3 h-9 w-72 max-w-full" />
        <Skeleton className="mt-6 h-48 w-full" />
      </main>
    );
  }
  if (query.isError || !part) {
    const missing = query.error instanceof HttpError && query.error.status === 404;
    return (
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8"
      >
        <BackLink />
        <h1 className="m-0 mt-2 t-title">{missing ? "Part not found" : "Couldn't load this part"}</h1>
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert
            bare
            message={
              missing ? "We can't find that part." : (query.error?.message ?? "Could not load this part.")
            }
            onRetry={missing ? undefined : () => void query.refetch()}
          />
        </div>
      </main>
    );
  }

  const level = insight?.reorderPoint.effective ?? reorderAt(part);
  const canAccept = role === "admin" || role === "manager";
  const missingInsight = insightQuery.isError;

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8"
    >
      <BackLink />
      {justAdded && role && canPrint(role) ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) px-4 py-3">
          <span className="t-body">Part added. Print its label now?</span>
          <Button onClick={printLabel}>Print label</Button>
        </div>
      ) : null}
      {problem ? (
        <div className="mt-2 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={problem} />
        </div>
      ) : null}

      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 t-title text-(--text-primary)">{part.name}</h1>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-2 t-body text-(--text-secondary)">
            <span className="t-mono">{part.sku}</span>
            {part.partNo ? <span>· Part no. {part.partNo}</span> : null}
            <StockBadge onHand={part.onHand} reorderAt={level} />
            {insight ? (
              <Badge tone={insight.abc === "A" ? "brand" : "neutral"}>{`Class ${insight.abc}`}</Badge>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          {role && canPrint(role) ? (
            <Button variant="secondary" icon="printer" onClick={printLabel}>
              Print label
            </Button>
          ) : null}
          {manage ? (
            <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
              Edit
            </Button>
          ) : null}
        </div>
      </header>

      <div className="mt-6">
        <Tabs
          id="part"
          label="Part information"
          value={tab}
          onChange={(t) => change({ tab: t === "overview" ? null : t, page: null })}
          tabs={tabs}
        />
      </div>

      <div role="tabpanel" id="part-panel" aria-labelledby={tabId("part", tab)} className="mt-3">
        {tab === "overview" ? (
          <div className="grid items-start gap-4 min-[1100px]:grid-cols-[1fr_360px]">
            <div className="grid gap-4">
              <StockCard part={part} insight={insight} />
              <LevelCard sku={part.sku} level={level} />
              <MechanicCard sku={part.sku} />
            </div>
            <div className="grid gap-4">
              <ReorderCard part={part} insight={insight} canAccept={canAccept} missing={missingInsight} />
              <CodeCard part={part} canPrint={role !== null && canPrint(role)} onPrint={printLabel} />
              <DetailsCard part={part} />
            </div>
          </div>
        ) : null}
        {tab === "movements" ? (
          <MovementsTab
            sku={part.sku}
            page={page}
            onPage={(p) => change({ page: p > 1 ? String(p) : null })}
          />
        ) : null}
        {tab === "requests" ? <RequestsTab sku={part.sku} /> : null}
        {tab === "purchases" ? <PurchasesTab sku={part.sku} /> : null}
        {tab === "suppliers" ? <SuppliersTab sku={part.sku} /> : null}
      </div>

      {editing ? (
        <PartFormSheet
          mode="edit"
          part={part}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            toast("Changes saved");
          }}
        />
      ) : null}
    </main>
  );
}
