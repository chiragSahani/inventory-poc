import type { ReactElement } from "react";

// The Accretion Industries mark, redrawn as SVG from the logo so it stays sharp at any size:
// a red triangle cut by two stripes, beside an ink bar with a cut through its top.
export function BrandMark({ className = "" }: { className?: string }): ReactElement {
  return (
    <svg viewBox="40 30 430 525" aria-hidden="true" className={className}>
      <defs>
        <mask id="brand-cut" maskUnits="userSpaceOnUse" x="40" y="30" width="430" height="525">
          <rect x="40" y="30" width="430" height="525" fill="white" />
          <g stroke="black" fill="none">
            <path d="M142 562 402 243" strokeWidth="14" />
            <path d="M240 562 410 352" strokeWidth="12" />
            <path d="M404 224 472 146" strokeWidth="12" />
          </g>
        </mask>
      </defs>
      <g mask="url(#brand-cut)">
        <path d="M42 552 402 118V552Z" className="fill-brand" />
        <path d="M410 98 465 35V552H410Z" className="fill-ink" />
      </g>
    </svg>
  );
}

// "ACCRETION" in brand red over "INDUSTRIES" in ink, both stretched to one width like the logo.
export function Wordmark({ className = "" }: { className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 300 80" role="img" aria-label="Accretion Industries" className={className}>
      <text
        x="0"
        y="34"
        fontSize="44"
        fontWeight="700"
        textLength="300"
        lengthAdjust="spacing"
        className="fill-brand"
      >
        ACCRETION
      </text>
      <text
        x="0"
        y="76"
        fontSize="30"
        fontWeight="600"
        textLength="300"
        lengthAdjust="spacing"
        className="fill-ink"
      >
        INDUSTRIES
      </text>
    </svg>
  );
}

// Mark and wordmark side by side. `className` sets the height, for example "h-10".
export function BrandLogo({ className = "h-10" }: { className?: string }): ReactElement {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <BrandMark className="h-full w-auto" />
      <Wordmark className="h-full w-auto" />
    </div>
  );
}

export function Tagline({ className = "" }: { className?: string }): ReactElement {
  return (
    <p className={`m-0 flex items-center gap-3 font-serif text-[15px] italic text-label-2 ${className}`}>
      Together we progress
      <span aria-hidden="true" className="h-px flex-1 bg-label/70" />
    </p>
  );
}
