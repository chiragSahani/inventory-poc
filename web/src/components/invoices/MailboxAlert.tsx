import type { ReactElement } from "react";
import { timeAgo } from "../../lib/format";
import type { InvoiceList } from "../../lib/invoices";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";

interface MailboxAlertProps {
  mailbox: InvoiceList["mailbox"];
  checking: boolean;
  onCheck: () => void;
}

export function MailboxAlert({ mailbox, checking, onCheck }: MailboxAlertProps): ReactElement {
  if (!mailbox.connected) {
    return (
      <Alert
        bare
        message="The spare parts mailbox isn't connected, so new invoices won't come in."
        actions={
          <Button variant="secondary" size="sm" loading={checking} onClick={onCheck}>
            Reconnect
          </Button>
        }
      />
    );
  }
  const checked = mailbox.lastCheckedAt ? ` · Last checked ${timeAgo(mailbox.lastCheckedAt)}` : "";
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
