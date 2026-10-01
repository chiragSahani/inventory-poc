import { useRef, type ReactElement } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

interface Props {
  label: string;
  pending: boolean;
  disabled: boolean;
}

export function SubmitButton({ label, pending, disabled }: Props): ReactElement {
  const ref = useRef<HTMLButtonElement>(null);
  const { contextSafe } = useGSAP({ scope: ref });

  const press = (scale: number): void => {
    contextSafe(() => {
      if (ref.current)
        gsap.to(ref.current, {
          scale,
          duration: scale < 1 ? 0.12 : 0.3,
          ease: scale < 1 ? "power2.out" : "back.out(3)",
        });
    })();
  };

  return (
    <button
      ref={ref}
      type="submit"
      disabled={disabled}
      aria-busy={pending}
      onPointerDown={() => !disabled && press(0.98)}
      onPointerUp={() => press(1)}
      onPointerLeave={() => press(1)}
      onPointerCancel={() => press(1)}
      className="mt-6 grid h-[52px] w-full cursor-pointer place-items-center rounded-[14px] border-0 bg-primary font-[inherit] text-[16px] font-semibold text-on-primary shadow-button disabled:cursor-default disabled:opacity-40"
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="size-5 animate-spin rounded-full border-[2.5px] border-on-primary border-t-transparent opacity-80"
        />
      ) : null}
      <span className={pending ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}
