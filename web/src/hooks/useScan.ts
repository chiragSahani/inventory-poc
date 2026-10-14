import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { Customer } from "../lib/customers";
import { useAuth, type Role } from "../lib/auth";
import { formatNumber } from "../lib/format";
import { HttpError } from "../lib/http";
import { canManage } from "../lib/parts";
import { requestReorder, type ReorderState } from "../lib/reorders";
import {
  SAME_CODE_MS,
  lookupPart,
  NEW_CUSTOMER,
  modesFor,
  viewModesFor,
  remember,
  type Mode,
  type Party,
  type ScanPart,
} from "../lib/scan";
import { customerChoicesOptions } from "../lib/customers";
import { poOptions } from "../lib/purchaseOrders";
import { vendorsOptions } from "../lib/vendors";
import { stockLevel } from "../components/ui/StockBadge";
import { clampQty } from "../components/ui/Stepper";
import { customerName, type Lookup } from "../components/scan/PartCard";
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
  const [customerPick, setCustomerPick] = useState(() => remember("scan.customer") ?? "");
  const [vendorPick, setVendorPick] = useState(() => remember("scan.vendor") ?? "");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [reorder, setReorder] = useState<ReorderState>({ kind: "idle" });
  const session = useScanSession(lookupPart, canScan);
  const listening = useListening(CODE_FIELD_ID);
  const now = useNow(session.rows.length > 0);
  const customerList = useQuery({ ...customerChoicesOptions(), enabled: canScan }).data;
  const vendorList = useQuery({ ...vendorsOptions(), enabled: canScan && !poId }).data;
  const orderVendor = useQuery({ ...poOptions(poId ?? ""), enabled: canScan && Boolean(poId) }).data?.supplierName;
  const [added, setAdded] = useState<Customer[]>([]);
  const customers = useMemo(() => {
    const listed = customerList?.items ?? [];
    return [...listed, ...added.filter((a) => !listed.some((c) => c.id === a.id))];
  }, [customerList, added]);
  const vendors = useMemo(() => (vendorList?.items ?? []).filter((v) => !v.blacklisted), [vendorList]);
  // A remembered choice only counts while it is still in the list.
  const canAddCustomer = role === "admin";
  const customerId = (canAddCustomer && customerPick === NEW_CUSTOMER) || customers.some((c) => c.id === customerPick) ? customerPick : "";
  const vendorId = vendors.some((v) => v.id === vendorPick) ? vendorPick : "";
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

  const pickCustomer = useCallback((id: string): void => {
    setCustomerPick(id);
    remember("scan.customer", id);
  }, []);

  const confirm = useCallback(async (): Promise<void> => {
    if (!canScan || !part || !mode || session.saving || qty < 1) return;
    const issuing = mode === "issue";
    const customerArg = customerId === NEW_CUSTOMER ? { name: newName.trim(), phone: newPhone } : { id: customerId, name: customerName(customerId, customers, newName) };
    if (issuing && !customerArg.name) return;
    const byOrder = poId && mode === "receive";
    if (mode === "receive" && !byOrder && !vendorId) return;
    const onCustomerAdded = (c: Customer): void => {
      setAdded((a) => [...a, c]);
      pickCustomer(c.id);
    };
    const receiptSource = byOrder ? { ref: poId } : { supplierId: vendorId };
    const result = await session.confirm({
      part,
      mode,
      qty,
      ...(issuing ? { customer: customerArg, onCustomerAdded } : {}),
      ...(issuing ? {} : receiptSource),
    });
    if (result.status === "error") return;
    if (result.status === "saved" && result.part) setLookup({ kind: "result", part: result.part });
    if (issuing) {
      setNewName("");
      setNewPhone("");
    }
    setQty(1);
    focusField();
  }, [canScan, part, mode, session, customerId, customers, newName, newPhone, vendorId, qty, focusField, poId, pickCustomer]);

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

  const party: Party = {
    customers,
    customerId,
    onCustomer: pickCustomer,
    newName,
    onNewName: setNewName,
    newPhone,
    onNewPhone: setNewPhone,
    canAddCustomer,
    vendors,
    vendorId,
    onVendor: (id: string): void => {
      setVendorPick(id);
      remember("scan.vendor", id);
    },
    orderVendor: orderVendor ? { name: orderVendor } : null,
  };

  return {
    signedIn: auth.status === "signedIn",
    role,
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
    party,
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
