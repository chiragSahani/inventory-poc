import type { ReactElement } from "react";
import { Icon } from "../ui/Icon";

// A check and the word "Saved" that fade in and out. The text is always in the page so it is read out when it appears.
export function SavedMark({ show }: { show: boolean }): ReactElement {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1 t-footnote text-(--success-fg) transition-opacity duration-300 ${show ? "opacity-100" : "opacity-0"}`}
    >
      {show ? (
        <>
          <Icon name="check" size={14} />
          Saved
        </>
      ) : null}
    </span>
  );
}
