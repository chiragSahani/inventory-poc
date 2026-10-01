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
      if (ref.current) gsap.to(ref.current, { scale, duration: 0.12 });
    })();
  };

  return (
    <button
      ref={ref}
      type="submit"
      disabled={disabled}
      aria-busy={pending}
      onPointerDown={() => press(0.97)}
      onPointerUp={() => press(1)}
      onPointerLeave={() => press(1)}
      className="mt-6 grid h-[50px] w-full cursor-pointer place-items-center rounded-ui bg-primary text-[17px] font-semibold text-on-primary disabled:cursor-default disabled:opacity-40"
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="size-5 animate-spin rounded-full border-[2.5px] border-on-primary/35 border-t-on-primary"
        />
      ) : null}
      <span className={pending ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}
