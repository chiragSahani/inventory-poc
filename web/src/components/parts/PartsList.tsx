import { useRef, type ReactElement } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { prefersReducedMotion } from "../../hooks/useReducedMotion";
import type { Part } from "../../lib/parts";

interface Props {
  parts: Part[];
  selected: Set<string>;
  selectable: boolean;
  onToggle: (sku: string) => void;
}

export function LabelChip({ part }: { part: Part }): ReactElement {
  if (part.printedAt) return <span className="text-[13px] text-label-3">Printed</span>;
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-well px-2.5 text-[12px] font-semibold text-accent">
      To print
    </span>
  );
}

export function Stock({ part, className = "" }: { part: Part; className?: string }): ReactElement {
  return (
    <span className={`tabular-nums ${part.onHand === 0 ? "text-danger" : ""} ${className}`}>
      {part.onHand}
    </span>
  );
}

// Rows rise in once when a page of results first appears. Not on refetch, not under reduced motion.
function useRowsIn(ref: React.RefObject<HTMLElement | null>): void {
  useGSAP(
    () => {
      if (prefersReducedMotion() || !ref.current) return;
      gsap.from(ref.current.children, {
        y: 8,
        autoAlpha: 0,
        duration: 0.3,
        stagger: 0.03,
        ease: "power3.out",
      });
    },
    { scope: ref },
  );
}

function Pick({
  part,
  selected,
  onToggle,
}: {
  part: Part;
  selected: boolean;
  onToggle: (sku: string) => void;
}): ReactElement {
  return (
    <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
      <input
        type="checkbox"
        aria-label={`Select ${part.name}`}
        checked={selected}
        onChange={() => onToggle(part.sku)}
        className="size-[18px] accent-accent"
      />
    </label>
  );
}

export function PartsStack({ parts, selected, selectable, onToggle }: Props): ReactElement {
  const ref = useRef<HTMLUListElement>(null);
  useRowsIn(ref);
  return (
    <ul ref={ref} className="m-0 grid list-none gap-2 p-0">
      {parts.map((p) => (
        <li
          key={p.sku}
          className="flex items-center gap-1 rounded-[16px] border-[0.5px] border-hair bg-fill pl-1 pr-4 shadow-soft"
        >
          {selectable ? (
            <Pick part={p} selected={selected.has(p.sku)} onToggle={onToggle} />
          ) : (
            <span className="w-3" />
          )}
          <Link
            to={`/parts/${encodeURIComponent(p.sku)}`}
            className="flex min-h-[64px] min-w-0 flex-1 items-center justify-between gap-3 py-2 text-label no-underline"
          >
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{p.name}</span>
              <span className="block truncate text-[13px] text-label-2">
                {p.sku}
                {p.partNo ? ` · ${p.partNo}` : ""}
                {p.rack ? ` · Rack ${p.rack}` : ""}
              </span>
              <span className="mt-1 block">
                <LabelChip part={p} />
              </span>
            </span>
            <span className="grid justify-items-end">
              <Stock part={p} className="text-[22px] font-semibold" />
              <span className="text-[12px] text-label-3">in stock</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PartsTable({ parts, selected, selectable, onToggle }: Props): ReactElement {
  const ref = useRef<HTMLTableSectionElement>(null);
  useRowsIn(ref);
  const head = "px-4 py-3 text-left text-[13px] font-medium text-label-2";
  return (
    <div className="overflow-hidden rounded-[16px] border-[0.5px] border-hair bg-fill shadow-soft">
      <table className="w-full border-collapse text-[14px]">
        <thead>
          <tr className="border-b-[0.5px] border-hair">
            {selectable ? (
              <th className="w-11 px-1">
                <span className="sr-only">Select</span>
              </th>
            ) : null}
            <th className={head}>Code</th>
            <th className={head}>Part</th>
            <th className={head}>Part no.</th>
            <th className={head}>Rack</th>
            <th className={`${head} text-right`}>In stock</th>
            <th className={head}>Label</th>
          </tr>
        </thead>
        <tbody ref={ref}>
          {parts.map((p) => (
            <tr key={p.sku} className="border-b-[0.5px] border-hair last:border-b-0">
              {selectable ? (
                <td className="px-1">
                  <Pick part={p} selected={selected.has(p.sku)} onToggle={onToggle} />
                </td>
              ) : null}
              <td className="px-4 py-2 text-label-2">{p.sku}</td>
              <td className="px-4 py-2 font-semibold">
                <Link
                  to={`/parts/${encodeURIComponent(p.sku)}`}
                  className="inline-flex min-h-[44px] items-center text-label no-underline hover:text-accent"
                >
                  {p.name}
                </Link>
              </td>
              <td className="px-4 py-2 text-label-2">{p.partNo ?? "—"}</td>
              <td className="px-4 py-2 text-label-2">{p.rack ?? "—"}</td>
              <td className="px-4 py-2 text-right font-semibold">
                <Stock part={p} />
              </td>
              <td className="px-4 py-2">
                <LabelChip part={p} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
