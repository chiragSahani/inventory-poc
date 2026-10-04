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
