import type { ReactElement } from "react";
import { Badge } from "./Badge";
import { Icon } from "./Icon";
import { rowClass } from "./Panel";

interface InvoiceRowProps {
  supplier: string;
  number: string;
  when: string;
  kind: "tax" | "proforma" | "unknown";
}

const labels = { tax: "Tax invoice", proforma: "Proforma", unknown: "Invoice" } as const;

export function InvoiceRow({ supplier, number, when, kind }: InvoiceRowProps): ReactElement {
  const proforma = kind === "proforma";
  return (
    <li className={rowClass}>
      <span
        className={`grid size-(--well-sm) shrink-0 place-items-center rounded-(--radius-lg) ${proforma ? "bg-(--info-bg) text-(--info-fg)" : "bg-(--bg-sunken) text-(--text-primary)"}`}
      >
        <Icon name="invoices" />
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="m-0 t-body-medium text-(--text-primary)">{supplier}</p>
        <p className="m-0 t-small-medium text-(--text-secondary)">
          <span className="t-mono">{number}</span> · {when}
        </p>
      </div>
      <Badge tone={proforma ? "info" : "neutral"}>{labels[kind]}</Badge>
    </li>
  );
}
