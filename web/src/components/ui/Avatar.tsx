import type { ReactElement } from "react";

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

export function Avatar({ name, small = false }: { name: string; small?: boolean }): ReactElement {
  return (
    <span
      role="img"
      aria-label={name}
      className={`inline-grid ${small ? "size-8" : "size-(--control-sm)"} shrink-0 place-items-center rounded-full bg-(--bg-muted) t-small-medium text-(--text-primary)`}
    >
      <span aria-hidden="true">{initials(name)}</span>
    </span>
  );
}
