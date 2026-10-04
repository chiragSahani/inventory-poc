import { useState, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { HttpError, openPdfTab, showPdf } from "../../lib/http";
import { fetchPoPdf, poShareText } from "../../lib/purchaseOrders";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Skeleton } from "../ui/Skeleton";

interface Props {
  id: string | null;
  onClose: () => void;
  onCopied: () => void;
}

export function ShareDialog({ id, onClose, onCopied }: Props): ReactElement {
  return (
    <Dialog open={id !== null} onClose={onClose} title="Share this order">
      {id ? <ShareBody id={id} onCopied={onCopied} onClose={onClose} /> : null}
    </Dialog>
  );
}

function ShareBody({ id, onCopied, onClose }: { id: string; onCopied: () => void; onClose: () => void }): ReactElement {
  const query = useQuery({ queryKey: ["purchase-orders", "share", id], queryFn: () => poShareText(id), staleTime: 0 });
  const [problem, setProblem] = useState<string | null>(null);

  const copy = (): void => {
    if (!query.data) return;
    navigator.clipboard
      .writeText(query.data.text)
      .then(() => {
        setProblem(null);
        onCopied();
        onClose();
      })
      .catch(() => setProblem("Couldn't copy. Select the text above and copy it instead."));
  };
  const pdf = (): void => {
    setProblem(null);
    showPdf(openPdfTab(), () => fetchPoPdf(id)).catch((e: unknown) => setProblem(e instanceof HttpError ? e.message : "Couldn't make the PDF."));
  };

  return (
    <div className="mt-2 grid gap-4">
      <p className="m-0 t-body text-(--text-secondary)">Paste this in WhatsApp or an email to the vendor, or open it as a PDF.</p>
      {problem ? <Alert bare message={problem} /> : null}
      {query.isError ? <Alert bare message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {query.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {query.data ? (
        <pre tabIndex={0} aria-label="Message to the vendor" className="m-0 max-h-72 overflow-auto whitespace-pre-wrap rounded-(--radius-md) bg-(--bg-sunken) p-4 font-[inherit] t-callout text-(--text-primary)">
          {query.data.text}
        </pre>
      ) : null}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" icon="download" onClick={pdf}>
          Open PDF
        </Button>
        <Button icon="copy" disabled={!query.data} onClick={copy}>
          Copy text
        </Button>
      </div>
    </div>
  );
}
