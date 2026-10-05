import type { ReactElement, ReactNode } from "react";

interface SectionCardProps {
  /** The anchor the in-page nav links to. */
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  tone?: "default" | "danger";
}

// A white 12px card with a tinted header strip. The section is found from the in-page nav by its id.
export function SectionCard({ id, title, description, children, footer, tone = "default" }: SectionCardProps): ReactElement {
  const border = tone === "danger" ? "border-(--danger-fg)" : "border-(--border-subtle)";
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-section={id}
      className={`scroll-mt-6 overflow-hidden rounded-(--radius-xl) border ${border} bg-(--bg-surface) shadow-e1`}
    >
      <header className={`border-b ${border} bg-(--bg-subtle) p-5`}>
        <h2 id={`${id}-title`} tabIndex={-1} className="m-0 flex items-center gap-2 t-body font-semibold text-(--text-primary)">
          {title}
        </h2>
        {description ? <p className="m-0 mt-1 t-footnote text-(--text-secondary)">{description}</p> : null}
      </header>
      <div className="p-5">{children}</div>
      {footer ? <footer className={`flex flex-wrap items-center justify-end gap-3 border-t ${border} px-5 py-4`}>{footer}</footer> : null}
    </section>
  );
}
