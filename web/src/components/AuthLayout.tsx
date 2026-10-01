import { useRef, type ReactElement, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { EASE } from "../lib/motion";
import { GlassSheet } from "./GlassSheet";
import { Bearing, Bolt, Gear, Nut } from "./PartsGraphics";

// Soft colour field behind the glass. Blobs and parts only move with transform, and not at all when reduced.
const blobs = [
  "-left-[8%] -top-[10%] size-[46vmax] bg-brand/15",
  "-right-[12%] top-[18%] size-[38vmax] bg-warm/80",
  "-bottom-[18%] left-[18%] size-[42vmax] bg-ink/10",
  "-bottom-[8%] right-[10%] size-[22vmax] bg-brand/10",
];

export function AuthLayout({ children }: { children: ReactNode }): ReactElement {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      gsap.from("[data-sheet]", {
        y: reduced ? 0 : 28,
        scale: reduced ? 1 : 0.98,
        autoAlpha: 0,
        duration: reduced ? 0.2 : 0.7,
        ease: EASE.out,
      });
      if (reduced) return;
      gsap.utils.toArray<HTMLElement>("[data-spin]").forEach((el, i) => {
        gsap.to(el, { rotation: i % 2 ? -360 : 360, duration: 70 + i * 20, ease: "none", repeat: -1 });
      });
      gsap.utils.toArray<HTMLElement>("[data-blob]").forEach((el, i) => {
        gsap.to(el, {
          x: (i % 2 ? -1 : 1) * 70,
          y: (i < 2 ? 1 : -1) * 55,
          scale: 1.12,
          duration: 12 + i * 3,
          ease: "sine.inOut",
          repeat: -1,
          yoyo: true,
        });
      });
    },
    { scope: root },
  );

  return (
    <div ref={root} className="relative grid min-h-dvh place-items-center overflow-hidden bg-stage p-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {blobs.map((b) => (
          <div key={b} data-blob className={`absolute rounded-full blur-3xl will-change-transform ${b}`} />
        ))}
        {/* One piece per corner, sized by viewport height, so no two ever overlap. */}
        <div
          data-spin
          className="absolute -left-20 -top-[8vh] size-[clamp(180px,50vh,380px)] opacity-80 will-change-transform"
        >
          <Gear teeth={16} className="size-full" />
        </div>
        <div
          data-spin
          className="absolute bottom-[6vh] left-[4%] hidden size-[clamp(90px,22vh,170px)] will-change-transform md:block"
        >
          <Gear teeth={10} className="size-full" />
        </div>
        <div
          data-spin
          className="absolute -bottom-16 -right-12 size-[clamp(200px,48vh,360px)] will-change-transform"
        >
          <Bearing className="size-full" />
        </div>
        <div
          data-spin
          className="absolute right-[7%] top-[7vh] hidden size-[clamp(70px,13vh,110px)] will-change-transform md:block"
        >
          <Nut className="size-full" />
        </div>
        <div className="absolute left-[44%] top-[5vh] hidden w-[clamp(110px,20vh,180px)] -rotate-[28deg] md:block">
          <Bolt className="w-full" />
        </div>
      </div>
      <GlassSheet className="w-full max-w-[480px] p-7 md:p-10">
        <main>{children}</main>
      </GlassSheet>
    </div>
  );
}
