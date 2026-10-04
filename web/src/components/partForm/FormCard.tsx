import { useId, type ReactElement, type ReactNode } from "react";
import { Card } from "../ui/Card";

export function FormCard({ title, hint, children }: { title: string; hint?: string; children: ReactNode }): ReactElement {
  const id = useId();
  return (
    <Card as="section" aria-labelledby={id} className="p-5">
      <h2 id={id} className="m-0 t-headline text-(--text-primary)">
        {title}
      </h2>
      {hint ? <p className="m-0 mt-1 t-footnote text-(--text-secondary)">{hint}</p> : null}
      <div className="mt-4 grid gap-4">{children}</div>
    </Card>
  );
}
