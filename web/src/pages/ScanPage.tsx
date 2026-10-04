import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { formatNumber } from "../lib/format";
import { HttpError } from "../lib/http";
import { canManage } from "../lib/parts";
import {
  SAME_CODE_MS,
  UNDO_WINDOW_MS,
  lookupPart,
  mechanicsOptions,
  modesFor,
  remember,
  type Mode,
  type ScanPart,
} from "../lib/scan";
import { stockLevel } from "../components/ui/StockBadge";
import { useListening, useScannerBurst } from "../hooks/useScanner";
import { useNow } from "../hooks/useNow";
import { useScanSession } from "../hooks/useScanSession";
import { clampQty } from "../components/ui/Stepper";
import { PartCard, whoName, type Lookup } from "../components/scan/PartCard";
import { CODE_FIELD_ID, ScannerCard } from "../components/scan/ScannerCard";
import { SessionPanel } from "../components/scan/SessionPanel";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Badge } from "../components/ui/Badge";
import { Toast } from "../components/ui/Toast";

const initialMode = (allowed: Mode[]): Mode | null => {
  const last = remember("scan.mode");
  return allowed.find((m) => m === last) ?? allowed[0] ?? null;
};

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

function describe(found: ScanPart): string {
  const level = stockLevel(found.onHand, found.reorderAt ?? 0);
  const state = { out: "Out of stock.", low: "Low stock.", ok: "" }[level];
  return `${found.name}. ${formatNumber(found.onHand)} on hand. ${state}`.trim();
}

export function ScanPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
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
  const session = useScanSession(lookupPart);
  const listening = useListening(CODE_FIELD_ID);
  const now = useNow(session.rows.length > 0);
  const mechanicList = useQuery({ ...mechanicsOptions(), enabled: allowed.includes("issue") }).data;
  const mechanics = useMemo(() => mechanicList?.items ?? [], [mechanicList]);
  const part: ScanPart | null = lookup.kind === "result" ? lookup.part : null;
  const { announce, clearError } = session;

  const focusField = useCallback((): void => fieldRef.current?.focus(), []);

  const changeMode = useCallback(
    (next: Mode): void => {
      if (!allowed.includes(next)) return;
      setMode(next);
      remember("scan.mode", next);
      setQty(1);
      clearError();
      announce(next === "issue" ? "Issue mode" : "Receive mode");
    },
    [allowed, announce, clearError],
  );

  const submitCode = useCallback(
    async (raw: string): Promise<void> => {
      const code = raw.trim().toUpperCase();
      if (!code) return;
      setText("");
      const t = Date.now();
      const sameAgain = part && lastScan.current.code === code && t - lastScan.current.at < SAME_CODE_MS;
      lastScan.current = { code, at: t };
      if (sameAgain) {
        const max = mode === "issue" ? part.onHand : Number.MAX_SAFE_INTEGER;
        setQty((q) => clampQty(q + 1, 1, max));
        announce("Added 1 more.");
        return;
      }
      setLookup({ kind: "loading" });
      clearError();
      try {
        const found = await lookupPart(code);
        setLookup({ kind: "result", part: found });
        setQty(1);
        announce(describe(found));
      } catch (e) {
        const notFound = e instanceof HttpError && e.status === 404;
        setLookup({ kind: "error", message: messageOf(e), notFound, code });
        announce(messageOf(e));
      }
    },
    [mode, part, announce, clearError],
  );

  useScannerBurst((code) => void submitCode(code), focusField);

  const confirm = useCallback(async (): Promise<void> => {
    if (!part || !mode || session.saving) return;
    const name = whoName(who, mechanics, otherName);
    if (mode === "issue" && !name) return;
    const result = await session.confirm({ part, mode, qty, name });
    if (result.status === "error") return;
    if (result.status === "saved" && result.part) setLookup({ kind: "result", part: result.part });
    setQty(1);
    focusField();
  }, [part, mode, session, who, mechanics, otherName, qty, focusField]);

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

  if (auth.status !== "signedIn") return <></>;

  const toast = session.toast;
  const tryAgain = (code: string, notFound: boolean): void => {
    if (notFound) {
      setLookup({ kind: "idle" });
      focusField();
      return;
    }
    void submitCode(code);
  };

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
          saving={session.saving}
          saveError={session.error}
          onConfirm={() => void confirm()}
          onTryAgain={tryAgain}
          onAddPart={canManage(role) ? (code) => navigate(`/parts?add=1&code=${encodeURIComponent(code)}`) : null}
          onSwitchToReceive={allowed.includes("receive") ? () => changeMode("receive") : null}
          onReorder={() => navigate("/low-stock")}
        />
      </div>

      {mode ? (
        <div className="mt-6">
          <SessionPanel rows={session.rows} now={now} onUndo={(row) => void session.undoRow(row)} />
        </div>
      ) : null}

      <div aria-live="polite" className="sr-only">
        {session.announcement}
      </div>
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 grid place-items-center px-4 min-[900px]:bottom-6">
        {toast ? (
          <div className="pointer-events-auto">
            <Toast
              key={toast.key}
              message={toast.message}
              detail={toast.detail}
              actionLabel={toast.undo ? "Undo" : undefined}
              durationMs={UNDO_WINDOW_MS}
              onAction={() => void session.undoToast()}
              onClose={session.closeToast}
            />
          </div>
        ) : null}
      </div>
    </main>
  );
}
