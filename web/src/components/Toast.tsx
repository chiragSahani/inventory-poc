import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { prefersReducedMotion } from "../hooks/useReducedMotion";

const ToastContext = createContext<(message: string) => void>(() => undefined);
export const useToast = (): ((message: string) => void) => useContext(ToastContext);

function Bubble({ text }: { text: string }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      if (!prefersReducedMotion())
        gsap.from(ref.current, { y: 16, autoAlpha: 0, duration: 0.35, ease: "power3.out" });
    },
    { scope: ref },
  );
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-50 grid place-items-center px-4 md:bottom-6">
      <div
        ref={ref}
        role="status"
        className="rounded-full bg-ink px-4 py-2.5 text-[14px] font-medium text-on-primary shadow-soft"
      >
        {text}
      </div>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }): ReactElement {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef(0);
  const show = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setMessage(text);
    timer.current = window.setTimeout(() => setMessage(null), 4000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {message ? <Bubble key={message} text={message} /> : null}
    </ToastContext.Provider>
  );
}
