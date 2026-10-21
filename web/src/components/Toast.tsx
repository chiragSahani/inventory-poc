import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { prefersReducedMotion } from "../hooks/useReducedMotion";
import { FALLBACK_MESSAGE, HttpError } from "../lib/http";
import { Icon } from "./ui/Icon";
import { TOP_LAYER } from "./ui/topLayer";

type Tone = "info" | "error";
type Show = (message: string, tone?: Tone) => void;

const ToastContext = createContext<Show>(() => undefined);
export const useToast = (): Show => useContext(ToastContext);

// A failed save says so in a toast, unless the screen shows it at the field (meta: { inlineError: true }).
// Offline is left to the offline banner, and the queued work is sent when the connection is back.
function toastText(error: unknown): string | null {
  if (error instanceof HttpError && error.status === 0 && !navigator.onLine) return null;
  // A plain Error is one the app threw with its own words; a TypeError and the like are bugs, not copy.
  const ownWords = error instanceof HttpError || (error instanceof Error && error.constructor === Error);
  return ownWords ? error.message : FALLBACK_MESSAGE;
}

function Bubble({ text, tone }: { text: string; tone: Tone }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // A popover sits in the top layer, above an open dialog. Shown after the dialog, so on top of it.
    ref.current?.showPopover?.();
    if (!prefersReducedMotion())
      ref.current?.animate?.(
        [{ transform: "translateY(16px)", opacity: 0 }, { transform: "none", opacity: 1 }],
        { duration: 350, easing: "cubic-bezier(0.215, 0.61, 0.355, 1)" },
      );
  }, []);
  const error = tone === "error";
  return (
    <div
      ref={ref}
      popover={TOP_LAYER}
      className="pointer-events-none fixed inset-x-0 top-auto bottom-[calc(72px+env(safe-area-inset-bottom))] m-0 grid h-auto w-full place-items-center overflow-visible border-0 bg-transparent px-4 md:bottom-6"
    >
      <div
        role={error ? "alert" : "status"}
        className={`pointer-events-auto flex max-w-xl items-center gap-2 rounded-(--radius-xl) px-4 py-2.5 t-body font-medium shadow-e2 ${error ? "bg-(--danger-bg) text-(--danger-fg) ring-1 ring-(--danger-fg)/20" : "bg-ink text-on-primary"}`}
      >
        {error ? <Icon name="alert" size={18} className="shrink-0" /> : null}
        {text}
      </div>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }): ReactElement {
  const [toast, setToast] = useState<{ text: string; tone: Tone; at: number } | null>(null);
  const timer = useRef(0);
  const client = useContext(QueryClientContext);
  const show = useCallback<Show>((text, tone = "info") => {
    window.clearTimeout(timer.current);
    setToast({ text, tone, at: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), tone === "error" ? 6000 : 4000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(
    () =>
      client?.getMutationCache().subscribe((e) => {
        if (e.type !== "updated" || e.action.type !== "error" || e.mutation.meta?.inlineError) return;
        const text = toastText(e.action.error);
        if (text) show(text, "error");
      }),
    [client, show],
  );
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? <Bubble key={toast.at} text={toast.text} tone={toast.tone} /> : null}
    </ToastContext.Provider>
  );
}
