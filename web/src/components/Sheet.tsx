import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { prefersReducedMotion } from "../hooks/useReducedMotion";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

// Right-hand drawer from 760px, bottom sheet below. Slides with GSAP; no motion when reduced.
export function Sheet({ title, onClose, children }: Props): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const axis = (): "xPercent" | "yPercent" =>
    window.matchMedia("(min-width: 760px)").matches ? "xPercent" : "yPercent";

  const { contextSafe } = useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      gsap.from("[data-backdrop]", { autoAlpha: 0, duration: 0.25 });
      gsap.from("[data-panel]", { [axis()]: 100, duration: 0.4, ease: "power3.out" });
    },
    { scope: root },
  );

  const close = contextSafe((): void => {
    if (closing) return;
    setClosing(true);
    if (prefersReducedMotion()) {
      onClose();
      return;
    }
    gsap.to("[data-backdrop]", { autoAlpha: 0, duration: 0.2 });
    gsap.to("[data-panel]", { [axis()]: 100, duration: 0.25, ease: "power3.in", onComplete: onClose });
  });

  useEffect(() => {
    panel.current?.focus();
    document.body.classList.add("overflow-hidden");
    return () => document.body.classList.remove("overflow-hidden");
  }, []);

  return createPortal(
    <div ref={root}>
      <div data-backdrop onClick={close} className="fixed inset-0 z-30 bg-label/30" />
      <div
        ref={panel}
        data-panel
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(e) => e.key === "Escape" && close()}
        className="fixed inset-x-0 bottom-0 z-40 flex max-h-[92dvh] flex-col rounded-t-[20px] border-[0.5px] border-hair bg-fill shadow-soft outline-none md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[460px] md:rounded-l-[20px] md:rounded-tr-none"
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 className="m-0 text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="grid size-11 cursor-pointer place-items-center rounded-[12px] border-0 bg-well text-label-2"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-2">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
