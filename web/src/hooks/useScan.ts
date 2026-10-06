import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, type Role } from "../lib/auth";
import { formatNumber } from "../lib/format";
import { HttpError } from "../lib/http";
import { canManage } from "../lib/parts";
import { requestReorder, type ReorderState } from "../lib/reorders";
import {
  SAME_CODE_MS,
  lookupPart,
  mechanicsOptions,
  modesFor,
  viewModesFor,
  remember,
  type Mechanic,
  type Mode,
  type ScanPart,
} from "../lib/scan";
import { stockLevel } from "../components/ui/StockBadge";
import { clampQty } from "../components/ui/Stepper";
import { whoName, type Lookup } from "../components/scan/PartCard";
import { CODE_FIELD_ID } from "../components/scan/ScannerCard";
import { useListening, useScannerBurst } from "./useScanner";
import { useNow } from "./useNow";
import { useScanSession } from "./useScanSession";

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

// All of the scan screen's behaviour, shared by the desktop and phone layouts.
export function useScan() {
  const auth = useAuth();
  const navigate = useNavigate();
  // Opened from a purchase order: everything received here counts against that order.
  const poId = useSearchParams()[0].get("po");
  const role: Role = auth.status === "signedIn" ? auth.user.role : "mechanic";
  const canScan = modesFor(role).length > 0;
  const allowed = viewModesFor(role);
  const fieldRef = useRef<HTMLInputElement>(null);
  const lastScan = useRef({ code: "", at: 0 });
  const [mode, setMode] = useState<Mode | null>(() => (poId && allowed.includes("receive") ? "receive" : initialMode(allowed)));
  const [text, setText] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ kind: "idle" });
  const [qty, setQty] = useState(1);
  const [who, setWho] = useState(() => remember("scan.mechanic") ?? "");
  const [otherName, setOtherName] = useState("");
  const [reorder, setReorder] = useState<ReorderState>({ kind: "idle" });
  const session = useScanSession(lookupPart, canScan);
  const listening = useListening(CODE_FIELD_ID);
  const now = useNow(session.rows.length > 0);
  const mechanicList = useQuery({ ...mechanicsOptions(), enabled: canScan }).data;
  const mechanics: Mechanic[] = useMemo(() => mechanicList?.items ?? [], [mechanicList]);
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
      setReorder({ kind: "idle" });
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
    if (!canScan || !part || !mode || session.saving) return;
    const name = whoName(who, mechanics, otherName);
    if (mode === "issue" && !name) return;
    const result = await session.confirm({ part, mode, qty, name, ...(poId && mode === "receive" ? { ref: poId } : {}) });
    if (result.status === "error") return;
    if (result.status === "saved" && result.part) setLookup({ kind: "result", part: result.part });
    setQty(1);
    focusField();
  }, [canScan, part, mode, session, who, mechanics, otherName, qty, focusField, poId]);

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

  // "Request reorder" tells the owner. Nothing is ordered from a supplier.
  const sendReorder = async (): Promise<void> => {
    if (!part) return;
    setReorder({ kind: "saving" });
    try {
      const made = await requestReorder(part.sku);
      setReorder({ kind: "sent", qty: made.qty });
      announce(`The owner has been told. ${made.qty} requested.`);
    } catch (e) {
      setReorder({ kind: "error", message: messageOf(e) });
    }
  };

  const tryAgain = (code: string, notFound: boolean): void => {
    if (notFound) {
      setLookup({ kind: "idle" });
      focusField();
      return;
    }
    void submitCode(code);
  };

  return {
    signedIn: auth.status === "signedIn",
    poId,
    allowed,
    canScan,
    mode,
    changeMode,
    text,
    setText,
    lookup,
    dismiss: (): void => setLookup({ kind: "idle" }),
    qty,
    setQty,
    who,
    onWho: (v: string): void => {
      setWho(v);
      remember("scan.mechanic", v);
    },
    otherName,
    setOtherName,
    mechanics,
    session,
    listening,
    now,
    fieldRef,
    submitCode,
    confirm,
    tryAgain,
    onAddPart: canManage(role) ? (code: string): void => void navigate(`/parts/new?code=${encodeURIComponent(code)}`) : null,
    onSwitchToReceive: canScan && allowed.includes("receive") ? (): void => changeMode("receive") : null,
    reorder,
    onReorder: (): void => void sendReorder(),
    listeningField: listening,
  };
}

export type Scan = ReturnType<typeof useScan>;
