import type { ReactElement } from "react";

// Spare-parts line art drawn as SVG: gears, a bearing, a hex nut and a bolt. Decorative only.
function gearPath(teeth: number, outer: number, inner: number): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const corners: Array<[number, number]> = [
      [inner, a],
      [outer, a + step * 0.18],
      [outer, a + step * 0.5],
      [inner, a + step * 0.68],
    ];
    corners.forEach(([r, t]) =>
      pts.push(`${(50 + r * Math.cos(t)).toFixed(2)},${(50 + r * Math.sin(t)).toFixed(2)}`),
    );
  }
  return `M${pts.join("L")}Z`;
}

const art = "fill-glass stroke-brand/40";
const view = { viewBox: "0 0 100 100", fill: "none", strokeWidth: 1.2, strokeLinejoin: "round" } as const;

export function Gear({ teeth, className }: { teeth: number; className: string }): ReactElement {
  return (
    <svg {...view} className={`${art} ${className}`}>
      <path d={gearPath(teeth, 48, 39)} />
      <circle cx="50" cy="50" r="24" />
      <circle cx="50" cy="50" r="9" />
    </svg>
  );
}

export function Bearing({ className }: { className: string }): ReactElement {
  const balls = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
  return (
    <svg {...view} className={`${art} ${className}`}>
      <circle cx="50" cy="50" r="48" />
      <circle cx="50" cy="50" r="36" />
      <circle cx="50" cy="50" r="22" />
      {balls.map((a) => (
        <circle key={a} cx={50 + 29 * Math.cos(a)} cy={50 + 29 * Math.sin(a)} r="4.6" />
      ))}
    </svg>
  );
}

export function Nut({ className }: { className: string }): ReactElement {
  return (
    <svg {...view} className={`${art} ${className}`}>
      <path d="M50 4 90 27v46L50 96 10 73V27z" />
      <circle cx="50" cy="50" r="19" />
      <circle cx="50" cy="50" r="27" strokeDasharray="2 4" />
    </svg>
  );
}

export function Bolt({ className }: { className: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 100 40"
      fill="none"
      strokeWidth="1.2"
      strokeLinejoin="round"
      className={`${art} ${className}`}
    >
      <path d="M6 6h22l5 14-5 14H6l-5-14z" />
      <path d="M31 12h62v16H31z" />
      {[40, 48, 56, 64, 72, 80, 88].map((x) => (
        <path key={x} d={`M${x} 12l-4 16`} />
      ))}
    </svg>
  );
}
