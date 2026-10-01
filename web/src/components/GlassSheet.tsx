import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { makeRefractionMap } from "../lib/glassMap";

export type GlassMode = "refract" | "frost" | "solid";

const FILTER_ID = "glass-refract";
const RADIUS = 32;
const BEZEL = 22;

// Refraction needs backdrop-filter: url(#svg), which only Chromium supports. Safari and Firefox
// keep the frosted sheet. Reduced transparency drops the glass entirely.
export function glassMode(): GlassMode {
  if (window.matchMedia("(prefers-reduced-transparency: reduce)").matches) return "solid";
  return /Chrome\//.test(navigator.userAgent) ? "refract" : "frost";
}

interface Props {
  className?: string;
  children: ReactNode;
}

export function GlassSheet({ className = "", children }: Props): ReactElement {
  const sheet = useRef<HTMLDivElement>(null);
  const filter = useRef<SVGFilterElement>(null);
  const image = useRef<SVGFEImageElement>(null);
  const [mode] = useState<GlassMode>(glassMode);

  // Only a size change needs a new map. The sheet's height changes between steps.
  useEffect(() => {
    const el = sheet.current;
    if (mode !== "refract" || !el || typeof ResizeObserver === "undefined") return;
    let timer = 0;
    const update = (): void => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const url = w && h ? makeRefractionMap(w, h, RADIUS, BEZEL, 0.5) : null;
      if (!url || !filter.current || !image.current) return;
      for (const node of [filter.current, image.current]) {
        node.setAttribute("width", String(w));
        node.setAttribute("height", String(h));
      }
      image.current.setAttribute("href", url);
    };
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 60);
    });
    observer.observe(el);
    update();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [mode]);

  const modeClass = mode === "frost" ? "" : mode;
  return (
    <>
      {mode === "refract" ? (
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <defs>
            <filter
              ref={filter}
              id={FILTER_ID}
              filterUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="480"
              height="560"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                ref={image}
                x="0"
                y="0"
                width="480"
                height="560"
                preserveAspectRatio="none"
                result="map"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="map"
                scale="44"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      ) : null}
      <div
        ref={sheet}
        data-sheet
        className={`glass-sheet ${modeClass} rounded-[28px] md:rounded-[32px] ${className}`}
      >
        {children}
      </div>
    </>
  );
}
