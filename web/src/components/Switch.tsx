import { useRef, type ReactElement } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

interface Props {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ id, checked, onChange }: Props): ReactElement {
  const root = useRef<HTMLButtonElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  useGSAP(
    () => {
      const x = checked ? 20 : 0;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (first.current || reduced) gsap.set(thumb.current, { x });
      else gsap.to(thumb.current, { x, duration: 0.22, ease: "power3.out" });
      first.current = false;
    },
    { scope: root, dependencies: [checked] },
  );

  return (
    <button
      ref={root}
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-[31px] w-[51px] shrink-0 cursor-pointer rounded-full border-0 p-0.5 transition-colors ${checked ? "bg-accent" : "bg-label-4"}`}
    >
      <span ref={thumb} className="block size-[27px] rounded-full bg-card" />
    </button>
  );
}
