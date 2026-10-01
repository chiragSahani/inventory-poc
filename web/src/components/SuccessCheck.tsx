import { useRef, type ReactElement } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { success } from "../lib/motion";

export function SuccessCheck({ onDone }: { onDone: () => void }): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const circle = useRef<HTMLDivElement>(null);
  const check = useRef<SVGPathElement>(null);

  useGSAP(
    () => {
      if (!circle.current || !check.current) return;
      success(circle.current, check.current);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      gsap.delayedCall(reduced ? 0.3 : 1.1, onDone);
    },
    { scope: root },
  );

  return (
    <div ref={root} className="flex min-h-[300px] flex-1 flex-col items-center justify-center text-center">
      <div
        ref={circle}
        aria-hidden="true"
        className="grid size-[84px] place-items-center rounded-full bg-success text-on-panel"
      >
        <svg
          width="44"
          height="44"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path ref={check} d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </div>
      <h1 className="mt-5 text-[26px] font-bold leading-[1.1] md:text-[28px] md:font-semibold">Signed in</h1>
      <p className="mb-7 mt-1.5 text-[15px] text-label-2">Opening your store.</p>
    </div>
  );
}
