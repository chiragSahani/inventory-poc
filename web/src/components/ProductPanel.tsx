import { useRef, type ReactElement } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { EASE } from "../lib/motion";
import { BrandGlyph } from "./BrandGlyph";

// Weekly issues for the sparkline; 0 renders as the 2px empty track.
const bars = [28, 0, 0, 7, 0, 0, 7, 0, 14, 14, 0, 14, 0, 0];
const barHeight: Record<number, string> = { 0: "h-0.5", 7: "h-[7px]", 14: "h-3.5", 28: "h-7" };
const card = "absolute rounded-2xl bg-card px-5 py-[18px] text-[13px] text-card-label shadow-card";
const chip = "inline-flex h-6 items-center whitespace-nowrap rounded-xl px-2.5 text-[12px] font-semibold";
const button = "grid h-[34px] flex-1 place-items-center rounded-[9px] border text-[14px] font-semibold";

const steps: Array<{ name: string; tone: "done" | "now" | "todo" }> = [
  { name: "Ordered", tone: "done" },
  { name: "Confirmed", tone: "done" },
  { name: "On the way", tone: "now" },
  { name: "Received", tone: "todo" },
];
const stepDot = {
  done: "bg-card-label",
  now: "ring-2 ring-inset ring-card-accent",
  todo: "ring-2 ring-inset ring-card-border",
};

export function ProductPanel(): ReactElement {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const rise = reduced ? { autoAlpha: 0 } : { y: 24, autoAlpha: 0 };
      gsap
        .timeline({ defaults: { ease: EASE.out } })
        .from("[data-panel]", { ...rise, duration: reduced ? 0.2 : 0.55, stagger: 0.08 })
        .from("[data-card]", { ...rise, duration: reduced ? 0.2 : 0.8, stagger: 0.12 }, "-=0.3");
    },
    { scope: root },
  );

  return (
    <aside
      ref={root}
      aria-label="About Spare Parts Store"
      className="relative hidden overflow-hidden bg-panel px-[clamp(40px,5vw,72px)] py-16 text-on-panel lg:block"
    >
      <svg
        className="absolute inset-0 size-full"
        aria-hidden="true"
        viewBox="0 0 720 900"
        preserveAspectRatio="xMidYMax slice"
      >
        <g fill="none" stroke="currentColor">
          <circle cx="360" cy="690" r="150" strokeOpacity=".10" />
          <circle cx="360" cy="690" r="230" strokeOpacity=".08" strokeDasharray="4 7" />
          <circle cx="360" cy="690" r="320" strokeOpacity=".07" />
          <circle cx="360" cy="690" r="420" strokeOpacity=".06" strokeDasharray="4 7" />
          <circle cx="360" cy="690" r="530" strokeOpacity=".05" />
        </g>
      </svg>
      <div data-panel className="relative flex items-center gap-3 text-[18px] font-semibold">
        <span className="grid size-10 place-items-center rounded-[9px] bg-on-panel text-panel">
          <BrandGlyph size={21} />
        </span>
        Spare Parts Store
      </div>
      <h2
        data-panel
        className="relative mt-[88px] max-w-[580px] text-[clamp(34px,3.1vw,44px)] font-semibold leading-[1.08] tracking-[-0.03em]"
      >
        Every spare part, from order to machine.
      </h2>
      <p data-panel className="relative mt-5 max-w-[500px] text-[19px] leading-normal text-on-panel/70">
        Scan, approve, reorder and track your maintenance store in one place, with approvals on WhatsApp.
      </p>
      <div aria-hidden="true" className="absolute inset-x-[clamp(40px,5vw,72px)] bottom-16 h-[340px]">
        <div data-card className={`${card} left-0 top-[62px] w-[300px]`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-card-label-2">R-003 · Line 3, M-11</span>
            <span className={`${chip} bg-chip-steel text-card-accent`}>Waiting for you</span>
          </div>
          <div className="mt-3 text-[19px] font-semibold tracking-[-0.015em]">4 × Thrust Collar</div>
          <div className="text-card-label-2">Asked by Ramesh on WhatsApp · 56390H</div>
          <div className="mt-3.5 flex gap-2">
            <span className={`${button} border-card-label bg-card-label text-card`}>Approve</span>
            <span className={`${button} border-card-border`}>Reject</span>
          </div>
        </div>
        <div data-card className={`${card} left-[324px] top-0 w-[252px]`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-card-label-2">Felt · 755181</span>
            <span className={`${chip} bg-chip-danger text-card-danger`}>Order now</span>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <b className="text-[30px] font-semibold tracking-[-0.02em]">6</b>
            <span className="text-card-label-2">days of stock left</span>
          </div>
          <div className="mt-2 flex h-8 items-end gap-1">
            {bars.map((h, i) => (
              <i
                key={i}
                className={`w-2.5 rounded-[2px] ${barHeight[h]} ${h ? "bg-card-accent" : "bg-card-track"}`}
              />
            ))}
          </div>
          <div className="mt-1.5 text-[12px] text-card-label-3">Issued per week since June</div>
        </div>
        <div data-card className={`${card} left-[104px] top-[250px] w-[400px]`}>
          <div className="text-[15px] font-semibold tracking-[-0.015em]">
            PO-002 · Ludhiana Machine Spares
          </div>
          <div className="mb-2.5 mt-3.5 flex">
            {steps.map((s) => (
              <span
                key={s.name}
                className={`flex flex-1 flex-col items-center gap-1.5 text-[11px] ${s.tone === "todo" ? "text-card-label-3" : "text-card-label"}`}
              >
                <span className={`size-3 rounded-full ${stepDot[s.tone]}`} />
                {s.name}
              </span>
            ))}
          </div>
          <div className="text-card-label-2">Expected 1 Oct · supplier confirmed on WhatsApp</div>
        </div>
      </div>
    </aside>
  );
}
