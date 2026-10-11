import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { canSeeMoney } from "../../lib/auth";
import { invalidateStock } from "../../lib/invalidate";
import { cancelPo, closePo, sendPo, type PurchaseOrder } from "../../lib/purchaseOrders";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { TextField } from "../ui/TextField";

type Ask = "send" | "close" | "cancel" | null;

const COPY = {
  close: { title: "Close this order?", text: "Nothing more is expected on it. What has arrived stays in stock.", ok: "Close order", done: "Order closed" },
  cancel: { title: "Cancel this order?", text: "It will be kept in the list as cancelled. Nothing has arrived on it.", ok: "Cancel order", done: "Order cancelled" },
} as const;

interface Props {
  po: PurchaseOrder;
  manage: boolean;
  onShare: () => void;
}

// The buttons depend on where the order is: a draft is edited and sent; a sent one is received and closed.
export function PoActions({ po, manage, onShare }: Props): ReactElement {
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const [ask, setAsk] = useState<Ask>(null);
  const [expected, setExpected] = useState(po.expectedOn ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const open = po.status === "sent" || po.status === "partly";

  const run = useMutation<unknown, Error, Exclude<Ask, null>>({
    mutationFn: (what) => ({ send: () => sendPo(po.id, expected || undefined), close: () => closePo(po.id), cancel: () => cancelPo(po.id) })[what](),
    onSuccess: (_r, what) => {
      toast(what === "send" ? `${po.id} marked as sent` : COPY[what].done);
      setAsk(null);
      setProblem(null);
    },
    onError: (e) => setProblem(e.message),
    onSettled: () => invalidateStock(client),
  });

  const close = (): void => {
    setAsk(null);
    setProblem(null);
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {/* The shared order carries prices, so only the owner sends it. */}
        {manage && canSeeMoney() && po.status !== "cancelled" ? (
          <Button variant="secondary" icon="share" onClick={onShare}>
            Share
          </Button>
        ) : null}
        {manage && po.status === "draft" ? (
          <>
            <Button variant="secondary" icon="edit" onClick={() => void navigate(`/purchase-orders/${encodeURIComponent(po.id)}/edit`)}>
              Edit
            </Button>
            <Button icon="check" onClick={() => setAsk("send")}>
              Mark sent
            </Button>
          </>
        ) : null}
        {open ? (
          <Button icon="arrowDown" onClick={() => void navigate(`/scan?po=${encodeURIComponent(po.id)}`)}>
            Receive
          </Button>
        ) : null}
        {manage && open ? (
          <Button variant="secondary" onClick={() => setAsk("close")}>
            Close
          </Button>
        ) : null}
        {manage && (po.status === "draft" || po.status === "sent") ? (
          <Button variant="tertiary" onClick={() => setAsk("cancel")}>
            Cancel order
          </Button>
        ) : null}
      </div>

      <Dialog open={ask === "send"} onClose={close} title="Mark as sent?">
        <div className="mt-2 grid gap-4">
          <p className="m-0 t-body text-(--text-secondary)">Do this after you have sent the order to the vendor. The order can't be edited after that.</p>
          <TextField label="Expected delivery date" type="date" value={expected} onChange={(e) => setExpected(e.target.value)} hint="Leave empty to use the vendor's usual lead time." />
          {problem ? <Alert bare message={problem} /> : null}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={close}>
              Not yet
            </Button>
            <Button loading={run.isPending} onClick={() => run.mutate("send")}>
              Mark sent
            </Button>
          </div>
        </div>
      </Dialog>
      {(["close", "cancel"] as const).map((k) => (
        <Dialog key={k} open={ask === k} onClose={close} title={COPY[k].title}>
          <div className="mt-2 grid gap-4">
            <p className="m-0 t-body text-(--text-secondary)">{COPY[k].text}</p>
            {problem ? <Alert bare message={problem} /> : null}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={close}>
                Keep it
              </Button>
              <Button variant={k === "cancel" ? "destructive" : "primary"} loading={run.isPending} onClick={() => run.mutate(k)}>
                {COPY[k].ok}
              </Button>
            </div>
          </div>
        </Dialog>
      ))}
    </>
  );
}
