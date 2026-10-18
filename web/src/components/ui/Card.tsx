import type { ReactElement, ReactNode } from "react";

interface CardProps {
  as?: "div" | "section";
  className?: string;
  children: ReactNode;
  "aria-labelledby"?: string;
  "aria-busy"?: boolean;
}

export function Card({ as: Tag = "div", className = "", children, ...aria }: CardProps): ReactElement {
  return (
    <Tag
      {...aria}
      className={`rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) shadow-e1 ${className}`}
    >
      {children}
    </Tag>
  );
}

// One header row for every card: the title sits 16px from the top edge, the same as the side gutter, whatever
// controls share the row.
export const cardHeaderClass = "flex min-h-(--control-md) items-center justify-between gap-3 px-4 pt-2";
