import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { Role } from "../../lib/auth";
import { DEFAULT_PARAMS, canManage, partsListOptions } from "../../lib/parts";
import { requestsOptions } from "../../lib/requests";
import { navGroups } from "../sidebar/NavList";
import { Icon, type IconName } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";

interface Result {
  id: string;
  group: "Actions" | "Pages" | "Parts" | "Requests";
  label: string;
  hint?: string;
  icon: IconName;
  to: string;
}

const GROUP_ORDER: Result["group"][] = ["Actions", "Parts", "Requests", "Pages"];

function localResults(role: Role): Result[] {
  const manage = canManage(role);
  const actions: Result[] = [
    ...(manage ? [{ id: "a-add", group: "Actions" as const, label: "Add part", icon: "plus" as const, to: "/parts/new" }] : []),
    { id: "a-scan", group: "Actions", label: "Scan a part", icon: "scan", to: "/scan" },
    ...(manage ? [{ id: "a-upload", group: "Actions" as const, label: "Upload invoice", icon: "upload" as const, to: "/invoices?upload=1" }] : []),
  ];
  const pages = navGroups.flatMap((g) =>
    g.items.filter((i) => !i.roles || i.roles.includes(role)).map((i): Result => ({ id: `p-${i.to}`, group: "Pages", label: i.label, hint: g.label, icon: i.icon, to: i.to })),
  );
  return [...actions, ...pages];
}

function useDebounced(value: string, ms: number): string {
  const [out, setOut] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setOut(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return out;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  role: Role;
}

// Ctrl or Cmd + K. Type to find a part, a request, a page or an action; arrows move, Enter goes, Esc closes.
export function CommandPalette({ open, onClose, role }: CommandPaletteProps): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const listId = useId();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim(), 200);
  const searching = q.length >= 2;
  const manage = canManage(role);

  const parts = useQuery({ ...partsListOptions({ ...DEFAULT_PARAMS, q }, 5), enabled: open && searching });
  const requests = useQuery({
    ...requestsOptions({ status: "all", q, mechanic: "", sort: "newest", page: 1 }),
    enabled: open && searching && manage,
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      input.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const results = useMemo(() => {
    const needle = text.trim().toLowerCase();
    const local = localResults(role).filter((r) => !needle || r.label.toLowerCase().includes(needle));
    const found: Result[] = searching
      ? [
          ...(parts.data?.items ?? []).map((p): Result => ({ id: `part-${p.sku}`, group: "Parts", label: p.name, hint: p.partNo ? `${p.sku} · ${p.partNo}` : p.sku, icon: "parts", to: `/parts/${encodeURIComponent(p.sku)}` })),
          ...(requests.data?.items ?? []).slice(0, 5).map((r): Result => ({ id: `req-${r.id}`, group: "Requests", label: `${r.partName} × ${r.qty}`, hint: `${r.id} · ${r.mechanic}`, icon: "requests", to: `/requests?q=${encodeURIComponent(r.id)}&status=all` })),
        ]
      : [];
    return [...local, ...found].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  }, [text, role, searching, parts.data, requests.data]);

  const current = Math.min(active, Math.max(results.length - 1, 0));
  const go = (r: Result | undefined): void => {
    if (!r) return;
    onClose();
    navigate(r.to);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "ArrowDown") setActive((current + 1) % Math.max(results.length, 1));
    else if (e.key === "ArrowUp") setActive((current - 1 + results.length) % Math.max(results.length, 1));
    else if (e.key === "Enter") go(results[current]);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: "nearest" });
  }, [current, listId]);

  const loading = searching && (parts.isFetching || requests.isFetching);

  return (
    <dialog
      ref={ref}
      aria-label="Search and commands"
      onClose={() => {
        setText("");
        setActive(0);
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="mx-auto mt-[12vh] w-[min(640px,calc(100%-2rem))] rounded-(--radius-2xl) border-0 bg-(--bg-surface) p-0 text-(--text-primary) shadow-e2 backdrop:bg-(--bg-inverse)/40"
    >
      <div className="flex items-center gap-3 border-b border-(--border-subtle) px-4">
        <Icon name="search" size={20} className="text-(--text-secondary)" />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results.length ? `${listId}-${current}` : undefined}
          aria-autocomplete="list"
          aria-label="Search parts, requests, pages and actions"
          placeholder="Search parts, requests, pages and actions"
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
          className="min-h-14 w-full border-0 bg-transparent font-[inherit] t-body text-(--text-primary) placeholder:text-(--text-secondary) focus-visible:outline-none"
        />
        <kbd className="t-caption hidden rounded-(--radius-sm) bg-(--bg-muted) px-1.5 py-0.5 text-(--text-secondary) min-[900px]:inline">Esc</kbd>
        <IconButton label="Close search" icon="close" onClick={onClose} />
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="m-0 max-h-[50vh] list-none overflow-y-auto p-2">
        {results.map((r, i) => {
          const header = results[i - 1]?.group !== r.group;
          return (
            <li key={r.id} role="presentation">
              {header ? <p className="t-overline m-0 mt-2 px-2 py-1 text-(--text-secondary)">{r.group}</p> : null}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                onPointerMove={() => setActive(i)}
                onClick={() => go(r)}
                className={`flex min-h-(--control-md) items-center gap-3 rounded-(--radius-md) px-2 t-body ${i === current ? "bg-(--bg-selected)" : ""}`}
              >
                <Icon name={r.icon} size={18} className="text-(--text-secondary)" />
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                {r.hint ? <span className="t-mono t-caption truncate text-(--text-secondary)">{r.hint}</span> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {results.length === 0 && !loading ? <p className="m-0 px-4 pb-6 t-body text-(--text-secondary)">Nothing found for "{text.trim()}". Try a part name, code or part number.</p> : null}
      <p aria-live="polite" className="sr-only">
        {loading ? "Searching" : `${results.length} ${results.length === 1 ? "result" : "results"}`}
      </p>
    </dialog>
  );
}
