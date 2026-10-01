import { useRef, type ReactElement } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { revealMessage } from "../lib/motion";

interface Props {
  id: string;
  text: string | null;
  tone?: "danger" | "info";
}

const toneClass = {
  danger: "text-[13px] text-danger md:text-left",
  info: "text-center text-[15px] text-label-2",
};

export function FormMessage({ id, text, tone = "danger" }: Props): ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!ref.current) return;
      if (text) {
        revealMessage(ref.current);
        return;
      }
      gsap.set(ref.current, { clearProps: "height,opacity,visibility" });
    },
    { scope: ref, dependencies: [text] },
  );

  return (
    <div
      ref={ref}
      id={id}
      role={tone === "danger" ? "alert" : "status"}
      className={`invisible h-0 overflow-hidden leading-[1.35] ${toneClass[tone]}`}
    >
      <p className="mx-4 mb-0 mt-2 md:mx-0">{text}</p>
    </div>
  );
}
