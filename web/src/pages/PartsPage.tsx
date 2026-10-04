import { useEffect, useRef, useState, type ReactElement } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useAuth } from "../lib/auth";
import { PAGE_SIZE, canManage, canPrint, partsListOptions, type PartsPage as PartsData } from "../lib/parts";
import type { LabelChoice } from "../lib/labels";
import { Banner, PrimaryButton, SecondaryButton, Spinner } from "../components/Buttons";
import { useToast } from "../components/Toast";
import { ImportSheet } from "../components/parts/ImportSheet";
import { LabelDialog } from "../components/parts/LabelDialog";
import { PartFormSheet } from "../components/parts/PartFormSheet";
import { PartsStack, PartsTable } from "../components/parts/PartsList";

const initialSheet = (params: URLSearchParams): Open => (params.get("import") ? { kind: "import" } : null);

type Open = { kind: "add" } | { kind: "import" } | { kind: "labels"; preset: LabelChoice } | null;

function emptyText(filtered: boolean, manage: boolean): string {
  if (filtered) return "No parts match that search.";
  return manage
    ? "No parts yet. Add one, or upload your Excel sheet."
    : "No parts yet. A manager will add them.";
}

function Chips({
  notPrinted,
  onChange,
}: {
  notPrinted: boolean;
  onChange: (v: boolean) => void;
}): ReactElement {
  const chip = (on: boolean, label: string, value: boolean): ReactElement => (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(value)}
      className="min-h-[44px] cursor-pointer rounded-full border-0 bg-well px-4 font-[inherit] text-[14px] font-medium text-label-2 aria-pressed:bg-primary aria-pressed:text-on-primary"
    >
      {label}
    </button>
  );
  return (
    <div className="flex gap-2">
      {chip(!notPrinted, "All", false)}
      {chip(notPrinted, "Not printed", true)}
    </div>
  );
}

function Pager({ data, onPage }: { data: PartsData; onPage: (page: number) => void }): ReactElement {
  const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const to = Math.min(data.page * data.limit, data.total);
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-[14px] text-label-2">
      <span>
        Showing {from} to {to} of {data.total}
      </span>
      <div className="flex gap-2">
        <SecondaryButton disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
          Previous
        </SecondaryButton>
        <SecondaryButton disabled={to >= data.total} onClick={() => onPage(data.page + 1)}>
          Next
        </SecondaryButton>
      </div>
    </div>
  );
}

export function PartsPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const wide = useMediaQuery("(min-width: 760px)");
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const notPrinted = params.get("printed") === "false";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [text, setText] = useState(q);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Open>(() => (params.get("add") ? { kind: "add" } : initialSheet(params)));
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const role = auth.status === "signedIn" ? auth.user.role : null;
  const manage = role !== null && canManage(role);
  const print = role !== null && canPrint(role);
  const query = useQuery(partsListOptions({ q, notPrinted, page, limit: PAGE_SIZE }));
  const data = query.data as PartsData | undefined;

  const change = (edit: (next: URLSearchParams) => void): void =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        edit(next);
        return next;
      },
      { replace: true },
    );

  const search = (value: string): void => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      change((n) => {
        if (value.trim()) n.set("q", value.trim());
        else n.delete("q");
        n.delete("page");
      });
    }, 300);
  };
  const toggle = (sku: string): void =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(sku)) next.add(sku);
      return next;
    });
  const rowsKey = `${q}|${notPrinted}|${page}`;
  const List = wide ? PartsTable : PartsStack;

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-[960px] px-4 pb-10 md:px-10 md:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h1 className="m-0 text-[26px] font-semibold leading-[1.1] tracking-[-0.022em] md:text-[28px]">
          Parts
        </h1>
        <div className="flex flex-wrap gap-2">
          {print ? (
            <SecondaryButton
              onClick={() =>
                setOpen({ kind: "labels", preset: selected.size > 0 ? "selected" : "unprinted" })
              }
            >
              Print labels{selected.size > 0 ? ` (${selected.size})` : ""}
            </SecondaryButton>
          ) : null}
          {manage ? (
            <SecondaryButton onClick={() => setOpen({ kind: "import" })}>Upload Excel</SecondaryButton>
          ) : null}
          {manage ? <PrimaryButton onClick={() => setOpen({ kind: "add" })}>Add part</PrimaryButton> : null}
        </div>
      </div>

      <div className="sticky top-0 z-10 -mx-4 mt-3 grid gap-2 bg-stage px-4 pb-3 pt-2 md:static md:mx-0 md:bg-transparent md:px-0">
        <input
          type="search"
          aria-label="Search parts"
          placeholder="Search by name, code or part number"
          value={text}
          onChange={(e) => search(e.target.value)}
          className="h-11 w-full rounded-[12px] border-0 bg-well px-3.5 font-[inherit] text-[15px] text-label caret-accent outline-none placeholder:text-label-3 focus-visible:shadow-field-focus"
        />
        <Chips
          notPrinted={notPrinted}
          onChange={(v) =>
            change((n) => {
              if (v) n.set("printed", "false");
              else n.delete("printed");
              n.delete("page");
            })
          }
        />
      </div>

      {query.isPending ? (
        <p role="status" className="flex items-center gap-2 py-10 text-[15px] text-label-2">
          <Spinner /> Loading parts…
        </p>
      ) : null}
      {query.isError ? (
        <div className="grid gap-3 py-4">
          <Banner text={query.error.message} />
          <SecondaryButton onClick={() => void query.refetch()} className="justify-self-start">
            Try again
          </SecondaryButton>
        </div>
      ) : null}
      {data && data.items.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-[16px] border-[0.5px] border-hair bg-fill px-6 py-12 text-center shadow-soft">
          <p className="m-0 text-[15px] text-label-2">{emptyText(Boolean(q) || notPrinted, manage)}</p>
          {manage && !q && !notPrinted ? (
            <PrimaryButton onClick={() => setOpen({ kind: "add" })}>Add part</PrimaryButton>
          ) : null}
        </div>
      ) : null}
      {data && data.items.length > 0 ? (
        <>
          <List key={rowsKey} parts={data.items} selected={selected} selectable={print} onToggle={toggle} />
          <Pager
            data={data}
            onPage={(p) =>
              change((n) => {
                if (p > 1) n.set("page", String(p));
                else n.delete("page");
              })
            }
          />
        </>
      ) : null}

      {open?.kind === "add" ? (
        <PartFormSheet
          mode="add"
          code={params.get("code") ?? undefined}
          onClose={() => setOpen(null)}
          onSaved={(part) => {
            setOpen(null);
            toast("Part added");
            navigate(`/parts/${encodeURIComponent(part.sku)}`, { state: { justAdded: true } });
          }}
        />
      ) : null}
      {open?.kind === "import" ? (
        <ImportSheet
          onClose={() => setOpen(null)}
          onPrintNew={() => setOpen({ kind: "labels", preset: "unprinted" })}
        />
      ) : null}
      {open?.kind === "labels" ? (
        <LabelDialog selected={[...selected]} preset={open.preset} onClose={() => setOpen(null)} />
      ) : null}
    </main>
  );
}
