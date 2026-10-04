import type { CSSProperties, ReactElement } from "react";
import { rowClass } from "./Panel";

export function Skeleton({ className = "", style }: { className?: string; style?: CSSProperties }): ReactElement {
  return <span aria-hidden="true" style={style} className={`shimmer block rounded-(--radius-md) ${className}`} />;
}

export function SkeletonStat(): ReactElement {
  return (
    <div className="rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-5 shadow-e1">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-3 h-11 w-20" />
      <Skeleton className="mt-3 h-4 w-36" />
    </div>
  );
}

export function SkeletonRow(): ReactElement {
  return (
    <li className={rowClass} aria-hidden="true">
      <Skeleton className="size-(--control-sm) rounded-full" />
      <div className="flex-1">
        <Skeleton className="h-4 w-40 max-w-full" />
        <Skeleton className="mt-2 h-3 w-28" />
      </div>
      <Skeleton className="h-(--control-sm) w-24" />
    </li>
  );
}
