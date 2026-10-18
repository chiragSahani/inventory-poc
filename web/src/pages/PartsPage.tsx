import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { usePageInRange } from "../hooks/usePageInRange";
import { usePartsParams } from "../hooks/usePartsParams";
import { useAuth } from "../lib/auth";
import { DEPARTMENTS } from "../lib/departments";
import { formatNumber } from "../lib/format";
import { downloadCsv } from "../lib/partsExport";
import {
  DEFAULT_PARAMS,
  PAGE_SIZE,
  canManage,
  canPrint,
  partsListOptions,
  type Part,
  type PartFilter,
  type PartSort,
  type PartsPage as PartsData,
} from "../lib/parts";
import { vendorsOptions } from "../lib/vendors";
import { isTypingTarget } from "../lib/scanner";
import { BulkBar } from "../components/parts/BulkBar";
import { DeletePartDialog } from "../components/parts/DeletePartDialog";
import { ImportSheet } from "../components/parts/ImportSheet";
import { LabelDialog, type LabelSource } from "../components/parts/LabelDialog";
import { PartCards } from "../components/parts/PartCards";
import { PartsEmpty } from "../components/parts/PartsEmpty";
import { columnsFor, type PartsContext } from "../components/parts/columns";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { IconButton } from "../components/ui/IconButton";
import { Pagination } from "../components/ui/Pagination";
import { SearchField } from "../components/ui/SearchField";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Select } from "../components/ui/Select";
import { Skeleton } from "../components/ui/Skeleton";

const SEARCH_DELAY_MS = 150;
const SKELETON_ROWS = 8;
const FILTER_LABELS: Record<PartFilter, string> = {
  all: "All",
  unprinted: "Not printed",
  low: "Low",
  out: "Out",
};

const plural = (n: number, one: string, many: string): string => `${formatNumber(n)} ${n === 1 ? one : many}`;

function subtitle(total: number, categories: number, unprinted: number): string {
  const base = `${plural(total, "part", "parts")} across ${plural(categories, "category", "categories")}`;
  return unprinted > 0 ? `${base} · ${plural(unprinted, "label", "labels")} not printed` : base;
}

function describe(catalog: PartsData | undefined, none: boolean): string {
  if (none) return "No parts yet";
  if (!catalog) return "\u00a0";
  return subtitle(catalog.counts.all, catalog.categories.length, catalog.counts.unprinted);
}

function SkeletonRows(): ReactElement {
  return (
    <ul aria-hidden="true" className="m-0 list-none p-0">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <li
          key={i}
          className="flex h-(--row-min) items-center gap-4 border-b border-(--border-subtle) px-4 last:border-b-0"
        >
          <Skeleton className="size-5" />
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="ml-auto h-4 w-24" />
        </li>
      ))}
    </ul>
  );
}

export function PartsPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const desktop = useMediaQuery("(min-width: 900px)");
  const [params, change] = usePartsParams();
  const [text, setText] = useState(params.q);
  const [dialog, setDialog] = useState<"import" | null>(null);
  const [printing, setPrinting] = useState<LabelSource | null>(null);
  const [deleting, setDeleting] = useState<Part | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<{ key: string; parts: Map<string, Part> }>({
    key: "",
    parts: new Map(),
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  const query = useQuery(partsListOptions(params));
  const catalog = useQuery(partsListOptions(DEFAULT_PARAMS, 1)).data;
  const vendors = useQuery(vendorsOptions()).data?.items ?? [];
  const data: PartsData | undefined = query.data;
  usePageInRange(params.page, PAGE_SIZE, data?.total, (page) => change({ page: page > 1 ? String(page) : null }));

  const role = auth.status === "signedIn" ? auth.user.role : null;
  const manage = role !== null && canManage(role);
  const print = role !== null && canPrint(role);
  const rows = useMemo(() => data?.items ?? [], [data]);

  // A selection belongs to the search and filters it was made under; the page number does not count.
  const selectionKey = `${params.q}|${params.filter}|${params.category}|${params.department}|${params.vendor}`;
  const selected = useMemo(
    () => (picked.key === selectionKey ? picked.parts : new Map<string, Part>()),
    [picked, selectionKey],
  );
  const choose = (next: Map<string, Part>): void => setPicked({ key: selectionKey, parts: next });

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      setSearching(true);
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const search = (value: string): void => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => change({ q: value.trim() }), SEARCH_DELAY_MS);
  };
  const clearFilters = (): void => {
    setText("");
    change({ q: null, filter: null, category: null, department: null, vendor: null });
  };
  const sortBy = (id: PartSort): void => {
    const dir = params.sort === id && params.dir === "asc" ? "desc" : "asc";
    change({ sort: id === "name" && dir === "asc" ? null : id, dir: dir === "asc" ? null : dir });
  };
  const addPart = (): void => void navigate("/parts/new");
  const openPart = (p: Part, query = ""): void =>
    void navigate(`/parts/${encodeURIComponent(p.sku)}${query}`);

  const ctx: PartsContext = {
    sort: params.sort,
    dir: params.dir,
    selected,
    rows,
    canPrint: print,
    canManage: manage,
    canDelete: role === "admin",
    onSort: sortBy,
    onToggle: (p, on) => {
      const next = new Map(selected);
      if (on) next.set(p.sku, p);
      else next.delete(p.sku);
      choose(next);
    },
    onToggleAll: (on) => {
      const next = new Map(selected);
      for (const p of rows) {
        if (on) next.set(p.sku, p);
        else next.delete(p.sku);
      }
      choose(next);
    },
    onPrint: (p) => setPrinting({ kind: "parts", parts: [p] }),
    onEdit: (p) => openPart(p, "?edit=1"),
    onOpen: openPart,
    onDelete: setDeleting,
  };

  const counts = data?.counts ?? catalog?.counts;
  const total = catalog?.counts.all ?? 0;
  const none = catalog !== undefined && total === 0;
  const filtered =
    params.q !== "" || params.filter !== "all" || params.category !== "" || params.department !== "" || params.vendor !== "";
  const headline = describe(catalog, none);
  const printSource = (): LabelSource =>
    selected.size > 0 ? { kind: "parts", parts: [...selected.values()] } : { kind: "unprinted" };

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-40 min-[900px]:px-8 min-[900px]:pt-8 min-[900px]:pb-12"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-h1 text-(--text-primary)">Parts</h1>
          <p className="m-0 mt-1 t-small text-(--text-secondary)">{headline}</p>
        </div>
        {desktop ? (
          <div className="flex flex-wrap items-center gap-3">
            {manage ? (
              <Button variant="secondary" icon="upload" onClick={() => setDialog("import")}>
                Upload Excel
              </Button>
            ) : null}
            {print && !none ? (
              <Button variant="secondary" icon="printer" onClick={() => setPrinting(printSource())}>
                Print labels
              </Button>
            ) : null}
            {manage ? (
              <Button icon="plus" onClick={addPart}>
                Add part
              </Button>
            ) : null}
          </div>
        ) : (
          <IconButton
            label="Search parts"
            icon="search"
            aria-expanded={searching}
            onClick={() => setSearching((s) => !s)}
          />
        )}
      </header>

      {none ? (
        <PartsEmpty
          canManage={manage}
          desktop={desktop}
          onUpload={() => setDialog("import")}
          onAdd={addPart}
        />
      ) : (
        <Card as="section" aria-busy={query.isPending} className="mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-(--border-subtle) p-4">
            {desktop || searching ? (
              <SearchField
                inputRef={searchRef}
                label="Search parts"
                placeholder="Name, code or part number"
                value={text}
                onChange={search}
              />
            ) : null}
            <SegmentedControl
              label="Filter parts"
              value={params.filter}
              block={!desktop}
              scroll={!desktop}
              onChange={(filter) => change({ filter: filter === "all" ? null : filter })}
              options={(Object.keys(FILTER_LABELS) as PartFilter[]).map((f) => ({
                value: f,
                label: FILTER_LABELS[f],
                count: counts?.[f],
              }))}
            />
            <div className="flex w-full gap-3 min-[900px]:w-auto">
              <Select
                label="Department"
                className="min-w-0 flex-1 min-[900px]:min-w-44 [&>label]:sr-only"
                value={params.department}
                placeholder="All departments"
                options={DEPARTMENTS.map((d) => ({ value: d, label: d }))}
                onChange={(department) => change({ department })}
              />
              <Select
                label="Category"
                className="min-w-0 flex-1 min-[900px]:min-w-44 [&>label]:sr-only"
                value={params.category}
                placeholder="All categories"
                options={(catalog?.categories ?? []).map((c) => ({ value: c, label: c }))}
                onChange={(category) => change({ category })}
              />
              <Select
                label="Vendor"
                className="min-w-0 flex-1 min-[900px]:min-w-44 [&>label]:sr-only"
                value={params.vendor}
                placeholder="All vendors"
                options={vendors.map((v) => ({
                  value: v.id,
                  label: v.blacklisted ? `${v.name} (blacklisted)` : v.name,
                }))}
                onChange={(vendor) => change({ vendor })}
              />
            </div>
          </div>
          {desktop ? (
            <BulkBar
              count={selected.size}
              canPrint={print}
              onPrint={() => setPrinting(printSource())}
              onExport={() => downloadCsv([...selected.values()])}
              onClear={() => choose(new Map())}
            />
          ) : null}

          {query.isError && !data ? (
            <Alert message={query.error.message} onRetry={() => void query.refetch()} />
          ) : null}
          {query.isPending ? <SkeletonRows /> : null}
          {data && rows.length === 0 ? (
            <Alert
              tone="info"
              message={
                <>
                  <strong>No parts match</strong> Try a different name, code or part number, or clear the
                  filter.
                </>
              }
              actions={
                filtered ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          ) : null}
          {rows.length > 0 && desktop ? (
            <DataTable
              caption="Parts"
              columns={columnsFor(ctx)}
              rows={rows}
              rowKey={(p) => p.sku}
              rowClass={(p) => (selected.has(p.sku) ? "bg-(--bg-selected)" : "")}
              onRowClick={(p) => openPart(p)}
            />
          ) : null}
          {rows.length > 0 && !desktop ? <PartCards parts={rows} /> : null}

          {data && rows.length > 0 ? (
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-subtle) px-4 py-3">
              {data.total <= PAGE_SIZE ? (
                <p className="m-0 t-small-medium tabular text-(--text-secondary)">
                  1–{formatNumber(data.total)} of {formatNumber(data.total)}
                </p>
              ) : null}
              <Pagination
                page={params.page}
                pageSize={PAGE_SIZE}
                total={data.total}
                onChange={(page) => change({ page: page > 1 ? String(page) : null })}
              />
            </footer>
          ) : null}
        </Card>
      )}

      {!desktop && manage ? (
        <>
          <p className="m-0 mt-4 text-center t-body text-(--text-secondary)">Upload from a computer</p>
          <div className="fixed inset-x-4 bottom-[calc(var(--control-lg)+env(safe-area-inset-bottom)+0.75rem)] z-30">
            <Button size="lg" icon="plus" className="w-full" onClick={addPart}>
              Add part
            </Button>
          </div>
        </>
      ) : null}

      <ImportSheet
        open={dialog === "import"}
        onClose={() => setDialog(null)}
        onPrint={(codes) => setPrinting({ kind: "codes", codes })}
      />
      <LabelDialog source={printing} onClose={() => setPrinting(null)} />
      <DeletePartDialog
        part={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(part) => {
          setDeleting(null);
          toast(`Deleted ${part.name}`);
          const next = new Map(selected);
          next.delete(part.sku);
          choose(next);
          void client.invalidateQueries({ queryKey: ["parts"] });
        }}
      />
    </main>
  );
}
