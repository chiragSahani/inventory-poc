import type { ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { INVOICES_KEY, readInvoiceFile, type InvoiceDetail } from "../../lib/invoices";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";

// Lines are read from the PDF or photo on the server. This says what happened and lets a person ask again.
export function ReaderBar({ invoice }: { invoice: InvoiceDetail }): ReactElement | null {
  const client = useQueryClient();
  const hasLines = invoice.lines.length > 0;
  const read = useMutation({
    mutationFn: () => readInvoiceFile(invoice.id, hasLines),
    onSettled: () => client.invalidateQueries({ queryKey: INVOICES_KEY }),
  });
  if (!invoice.file) return null;
  const failed = read.isError ? read.error.message : invoice.autoRead?.error;

  const button = invoice.canRead ? (
    <Button variant="secondary" size="sm" icon="scan" loading={read.isPending} onClick={() => read.mutate()}>
      {hasLines ? "Read again, replacing the lines" : "Read lines from the file"}
    </Button>
  ) : null;

  if (failed) return <Alert bare tone="warning" message={failed} actions={button} />;
  if (invoice.autoRead && invoice.autoRead.lines > 0) {
    return <Alert bare tone="info" message={`${invoice.autoRead.lines} lines were read from the file. Check each one against the invoice before you apply.`} actions={button} />;
  }
  if (!invoice.canRead && !hasLines) {
    return <Alert bare tone="info" message="Reading lines from the file isn't set up on the server yet. Add the lines by hand." />;
  }
  if (!hasLines) return <Alert bare tone="info" message="Nothing has been read from this file yet." actions={button} />;
  return null;
}
