import type { ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { allInvoicesOptions } from "../lib/dashboard";
import { timeAgo } from "../lib/format";
import { QueryPanel } from "../components/dashboard/QueryPanel";
import { InvoiceRow } from "../components/ui/InvoiceRow";

export function InvoicesPage(): ReactElement {
  const invoices = useQuery(allInvoicesOptions());
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-12 min-[900px]:px-12 min-[900px]:pt-10">
      <h1 className="m-0 t-title text-(--text-primary)">Invoices</h1>
      <p className="m-0 mt-1 mb-8 t-body text-(--text-secondary)">Invoices received from suppliers.</p>
      <QueryPanel
        title="Latest invoices"
        query={invoices}
        skeletons={5}
        emptyText="No invoices yet"
        row={(i) => (
          <InvoiceRow key={i.id} supplier={i.supplier} number={i.number} when={timeAgo(i.at)} kind={i.kind} />
        )}
      />
    </main>
  );
}
