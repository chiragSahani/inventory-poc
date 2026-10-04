import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { confirmFeedback } from "../lib/feedback";
import { formatNumber } from "../lib/format";
import { HttpError } from "../lib/http";
import {
  SAME_CODE_MS,
  UNDO_WINDOW_MS,
  cancelIssue,
  createIssue,
  lookupPart,
  mechanicsOptions,
  modesFor,
  receiveStock,
  remember,
  undoReceive,
  type Mode,
  type ScanPart,
} from "../lib/scan";
import { stockLevel } from "../components/ui/StockBadge";
import { useListening, useScannerBurst } from "../hooks/useScanner";
import { useNow } from "../hooks/useNow";
import { clampQty } from "../components/ui/Stepper";
import { PartCard, whoName, type Lookup } from "../components/scan/PartCard";
import { CODE_FIELD_ID, ScannerCard } from "../components/scan/ScannerCard";
import { SessionPanel, type SessionRow } from "../components/scan/SessionPanel";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Badge } from "../components/ui/Badge";
import { Toast } from "../components/ui/Toast";

interface Saved {
  key: string;
  message: string;
  undo: () => Promise<unknown>;
}

const initialMode = (allowed: Mode[]): Mode | null => {
  const last = remember("scan.mode");
  return allowed.find((m) => m === last) ?? allowed[0] ?? null;
};

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

export function ScanPage(): ReactElement {
  const auth = useAuth();
  const client = useQueryClient();
  const role = auth.status === "signedIn" ? auth.user.role : "mechanic";
  const allowed = modesFor(role);
  const fieldRef = useRef<HTMLInputElement>(null);
  const lastScan = useRef({ code: "", at: 0 });
  const [mode, setMode] = useState<Mode | null>(() => initialMode(allowed));
  const [text, setText] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ kind: "idle" });
  const [qty, setQty] = useState(1);
  const [who, setWho] = useState(() => remember("scan.mechanic") ?? "");
  const [otherName, setOtherName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const listening = useListening(CODE_FIELD_ID);
  const now = useNow(rows.length > 0);
  const mechanicList = useQuery({ ...mechanicsOptions(), enabled: allowed.includes("issue") }).data;
  const mechanics = useMemo(() => mechanicList?.items ?? [], [mechanicList]);
  const part: ScanPart | null = lookup.kind === "result" ? lookup.part : null;

  const focusField = useCallback((): void => fieldRef.current?.focus(), []);

  const changeMode = useCallback(
    (next: Mode): void => {
      if (!allowed.includes(next)) return;
      setMode(next);
      remember("scan.mode", next);
      setQty(1);
      setSaveError(null);
      setAnnouncement(next === "issue" ? "Issue mode" : "Receive mode");
    },
    [allowed],
  );

  const show = useCallback((found: ScanPart): void => {
    setLookup({ kind: "result", part: found });
    setQty(1);
    setSaveError(null);
    const level = stockLevel(found.onHand, found.reorderAt ?? 0);
    const state = { out: "Out of stock.", low: "Low stock.", ok: "" }[level];
    setAnnouncement(`${found.name}. ${formatNumber(found.onHand)} on hand. ${state}`.trim());
  }, []);

  const submitCode = useCallback(
    async (raw: string): Promise<void> => {
      const code = raw.trim().toUpperCase();
      if (!code) return;
      setText("");
      const t = Date.now();
      const sameAgain = part && lastScan.current.code === code && t - lastScan.current.at < SAME_CODE_MS;
      lastScan.current = { code, at: t };
      if (sameAgain) {
        const max = mode === "issue" ? part.onHand : undefined;
        setQty((q) => clampQty(q + 1, 1, max ?? Number.MAX_SAFE_INTEGER));
        setAnnouncement("Added 1 more.");
        return;
      }
      setLookup({ kind: "loading" });
      try {
        show(await lookupPart(code));
      } catch (e) {
        const notFound = e instanceof HttpError && e.status === 404;
        setLookup({ kind: "error", message: messageOf(e), notFound });
        setAnnouncement(messageOf(e));
      }
    },
    [mode, part, show],
  );

  useScannerBurst((code) => void submitCode(code), focusField);

  const confirm = useCallback(async (): Promise<void> => {
    if (!part || !mode || saving) return;
    const name = whoName(who, mechanics, otherName);
    if (mode === "issue" && !name) return;
    setSaving(true);
    setSaveError(null);
    try {
      const entry = await save(part, mode, qty, name);
      confirmFeedback();
      setRows((r) => [entry.row, ...r]);
      setSaved(entry.saved);
      setAnnouncement(entry.saved.message);
      setLookup({ kind: "result", part: await lookupPart(part.sku) });
      setQty(1);
      focusField();
    } catch (e) {
      setSaveError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }, [part, mode, saving, who, mechanics, otherName, qty, focusField]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.altKey && e.code === "KeyI") changeMode("issue");
      else if (e.altKey && e.code === "KeyR") changeMode("receive");
      else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void confirm();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [changeMode, confirm]);

  const undoSaved = useCallback(async (entry: Saved): Promise<void> => {
    try {
      await entry.undo();
      setRows((r) => r.filter((x) => x.key !== entry.key));
      setAnnouncement("Undone.");
      void client.invalidateQueries({ queryKey: ["dashboard"] });
      if (part) setLookup({ kind: "result", part: await lookupPart(part.sku) });
    } catch (e) {
      setSaveError(messageOf(e));
    }
    focusField();
  }, [client, part, focusField]);

  const undoers = useRef(new Map<string, Saved>());
  useEffect(() => {
    if (saved) undoers.current.set(saved.key, saved);
  }, [saved]);

  if (auth.status !== "signedIn") return <></>;

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-12 min-[900px]:px-12 min-[900px]:pt-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-title text-(--text-primary)">Scan</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">Scan with the handheld scanner, the camera, or type a code.</p>
        </div>
        {allowed.length > 1 && mode ? (
          <SegmentedControl
            label="Mode"
            size="lg"
            value={mode}
            onChange={changeMode}
            options={[
              { value: "issue", label: "Issue", icon: "arrowUp" },
              { value: "receive", label: "Receive", icon: "arrowDown" },
            ]}
          />
        ) : null}
        {allowed.length === 1 ? <Badge tone="neutral">Receive stock</Badge> : null}
      </header>

      <div className="mt-8 grid gap-6 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ScannerCard fieldRef={fieldRef} value={text} onValue={setText} onSubmit={(c) => void submitCode(c)} listening={listening} />
        <PartCard
          lookup={lookup}
          mode={mode}
          qty={qty}
          onQty={setQty}
          mechanics={mechanics}
          who={who}
          onWho={(v) => {
            setWho(v);
            remember("scan.mechanic", v);
          }}
          otherName={otherName}
          onOtherName={setOtherName}
          saving={saving}
          saveError={saveError}
          onConfirm={() => void confirm()}
        />
      </div>

      {mode ? (
        <div className="mt-6">
          <SessionPanel
            rows={rows}
            now={now}
            onUndo={(row) => {
              const entry = undoers.current.get(row.key);
              if (entry) void undoSaved(entry);
            }}
          />
        </div>
      ) : null}

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 grid place-items-center px-4 min-[900px]:bottom-6">
        {saved ? (
          <div className="pointer-events-auto">
            <Toast
              key={saved.key}
              message={saved.message}
              actionLabel="Undo"
              durationMs={UNDO_WINDOW_MS}
              onAction={() => {
                setSaved(null);
                void undoSaved(saved);
              }}
              onClose={() => setSaved(null)}
            />
          </div>
        ) : null}
      </div>
    </main>
  );
}

interface Entry {
  row: SessionRow;
  saved: Saved;
}

// Saves one movement. Issue creates a request for approval (it may be approved at once for routine
// parts); receive adds stock straight away. Each returns what is needed to undo it.
async function save(part: ScanPart, mode: Mode, qty: number, name: string): Promise<Entry> {
  const at = Date.now();
  if (mode === "receive") {
    const done = await receiveStock(part.sku, qty);
    return {
      row: { key: done.id, kind: "received", pending: false, part: part.name, who: "you", qty, at },
      saved: {
        key: done.id,
        message: `${qty} × ${part.name} received`,
        undo: () => undoReceive(part.sku, done.id),
      },
    };
  }
  const made = await createIssue({ sku: part.sku, qty, issuedTo: name });
  const pending = made.status === "pending";
  return {
    row: { key: made.id, kind: "issued", pending, part: part.name, who: name, qty, at },
    saved: {
      key: made.id,
      message: pending ? `${made.id} sent for approval: ${qty} × ${part.name} for ${name}` : `${qty} × ${part.name} issued to ${name}`,
      undo: () => cancelIssue(made.id),
    },
  };
}
