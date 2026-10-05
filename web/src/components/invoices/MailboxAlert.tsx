import type { ReactElement } from "react";
import { formatRelative } from "../../lib/format";
import type { InvoiceList } from "../../lib/invoices";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";

interface MailboxAlertProps {
  mailbox: InvoiceList["mailbox"];
  checking: boolean;
  onCheck: () => void;
}

export function MailboxAlert({ mailbox, checking, onCheck }: MailboxAlertProps): ReactElement {
  if (mailbox.configured === false) {
    return (
      <Alert
        bare
        tone="info"
        message="The spare parts mailbox isn't set up on the server yet. Until it is, add invoices with Upload invoice."
      />
    );
  }
  if (!mailbox.connected) {
    return (
      <Alert
        bare
        message={
          mailbox.error
            ? `The spare parts mailbox isn't connected, so new invoices won't come in. ${mailbox.error}`
            : "The spare parts mailbox isn't connected, so new invoices won't come in."
        }
        actions={
          <Button variant="secondary" size="sm" loading={checking} onClick={onCheck}>
            Reconnect
          </Button>
        }
      />
    );
  }
  const checked = mailbox.lastCheckedAt ? ` · Last checked ${formatRelative(mailbox.lastCheckedAt)}` : "";
  return (
    <Alert
      bare
      tone="info"
      message={`Mailbox connected${checked}`}
      actions={
        <Button variant="secondary" size="sm" loading={checking} onClick={onCheck}>
          Check now
        </Button>
      }
    />
  );
}
