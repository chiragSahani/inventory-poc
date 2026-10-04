import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatNumber } from "../../lib/format";
import { LOW_STOCK_KEY } from "../../lib/lowStock";
import { PO_KEY, createPosFromLowStock } from "../../lib/purchaseOrders";
import { vendorsOptions } from "../../lib/vendors";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Select } from "../ui/Select";

export interface PoCandidate {
  partId: string;
  name: string;
  qty: number;
  supplierId?: string;
}

interface Props {
  open: boolean;
  items: PoCandidate[];
  onClose: () => void;
}

export function CreatePoDialog(props: Props): ReactElement {
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Create purchase orders" wide>
      {props.open ? <Body {...props} /> : null}
    </Dialog>
  );
}

function Body({ items, onClose }: Props): ReactElement {
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const vendors = (useQuery(vendorsOptions()).data?.items ?? []).filter((v) => !v.blacklisted);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const vendorOf = (i: PoCandidate): string => i.supplierId ?? picked[i.partId] ?? "";
  const name = (id: string): string => vendors.find((v) => v.id === id)?.name ?? "Vendor";
  const missing = items.filter((i) => !vendorOf(i));
  const groups = new Map<string, PoCandidate[]>();
  for (const i of items) if (vendorOf(i)) groups.set(vendorOf(i), [...(groups.get(vendorOf(i)) ?? []), i]);

  const create = useMutation({
    mutationFn: () => createPosFromLowStock(items.map((i) => ({ partId: i.partId, qty: i.qty, supplierId: vendorOf(i) }))),
    onSuccess: (r) => {
      void client.invalidateQueries({ queryKey: LOW_STOCK_KEY });
      void client.invalidateQueries({ queryKey: PO_KEY });
      toast(r.items.length === 1 ? `${r.items[0].id} created as a draft` : `${r.items.length} draft orders created`);
      onClose();
      void navigate(r.items.length === 1 ? `/purchase-orders/${encodeURIComponent(r.items[0].id)}` : "/purchase-orders?tab=draft");
    },
    onError: (e) => setProblem(e.message),
  });

  return (
    <div className="mt-2 grid gap-4">
      <p className="m-0 t-body text-(--text-secondary)">One draft order is made for each vendor, with each part's last cost filled in. You can change it before sending.</p>
      {problem ? <Alert bare message={problem} /> : null}
      {missing.length > 0 ? (
        <section aria-label="Parts that need a vendor" className="grid gap-3 rounded-(--radius-lg) bg-(--warning-bg) p-4">
          <p className="m-0 t-callout font-semibold text-(--warning-fg)">These parts have no vendor yet. Pick one for each.</p>
          {missing.map((i) => (
            <Select
              key={i.partId}
              label={`Vendor for ${i.name}`}
              value={picked[i.partId] ?? ""}
              placeholder="Pick a vendor"
              options={vendors.map((v) => ({ value: v.id, label: v.name }))}
              onChange={(v) => setPicked((p) => ({ ...p, [i.partId]: v }))}
            />
          ))}
        </section>
      ) : null}
      {[...groups].map(([id, lines]) => (
        <section key={id} aria-label={`Order to ${name(id)}`} className="rounded-(--radius-lg) border border-(--border-subtle) p-4">
          <h3 className="m-0 t-callout font-semibold">{name(id)}</h3>
          <ul className="m-0 mt-2 list-none p-0 t-callout text-(--text-secondary)">
            {lines.map((l) => (
              <li key={l.partId}>{`${l.name} × ${formatNumber(l.qty)}`}</li>
            ))}
          </ul>
        </section>
      ))}
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={missing.length > 0} loading={create.isPending} onClick={() => create.mutate()}>
          {groups.size > 1 ? `Create ${groups.size} draft orders` : "Create draft order"}
        </Button>
      </div>
    </div>
  );
}
