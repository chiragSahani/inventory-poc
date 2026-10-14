import { useState, type FormEvent, type ReactElement } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { invalidateStock } from "../lib/invalidate";
import { partOptionsQuery } from "../lib/invoices";
import { emptyPo, hasErrors, newLine, poBody, validatePo, valuesFromPo, type PoValues } from "../lib/poEditor";
import { createPo, poOptions, updatePo, type PurchaseOrder } from "../lib/purchaseOrders";
import { vendorsOptions } from "../lib/vendors";
import { LinesEditor } from "../components/purchaseOrders/LinesEditor";
import { useUnsavedGuard } from "../components/partForm/useUnsavedGuard";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Dialog } from "../components/ui/Dialog";
import { Icon } from "../components/ui/Icon";
import { Select } from "../components/ui/Select";
import { Skeleton } from "../components/ui/Skeleton";
import { DateField } from "../components/ui/DateField";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8";

function Form({ po, supplier }: { po?: PurchaseOrder; supplier?: string }): ReactElement {
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const auth = useAuth();
  const role = auth.status === "signedIn" ? auth.user.role : null;
  // The store never picks a vendor, and only the owner fills one in on a store's draft.
  const pickVendor = role === "admin" || (role === "manager" && (!po || po.supplierId !== null));
  const vendors = (useQuery({ ...vendorsOptions(), enabled: pickVendor }).data?.items ?? []).filter((v) => !v.blacklisted);
  const parts = useQuery(partOptionsQuery()).data?.items ?? [];
  const [baseline] = useState<PoValues>(() => (po ? valuesFromPo(po) : emptyPo(pickVendor ? supplier : undefined)));
  const [values, setValues] = useState<PoValues>(baseline);
  const [submitted, setSubmitted] = useState(false);
  const errors = validatePo(values, pickVendor);
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline);
  const guard = useUnsavedGuard(dirty);
  const back = po ? `/purchase-orders/${encodeURIComponent(po.id)}` : "/purchase-orders";

  const save = useMutation<PurchaseOrder, Error, void>({
    mutationFn: () => (po ? updatePo(po.id, poBody(values)) : createPo(poBody(values))),
    onSuccess: (done) => {
      void invalidateStock(client);
      toast(po ? "Changes saved" : `${done.id} created as a draft`);
      void navigate(`/purchase-orders/${encodeURIComponent(done.id)}`);
    },
  });

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setSubmitted(true);
    if (!hasErrors(errors)) save.mutate();
  };

  return (
    <main id="main" tabIndex={-1} className={MAIN}>
      <Link to={back} className="inline-flex min-h-(--control-md) items-center gap-1 t-body-medium text-(--text-brand) no-underline">
        <Icon name="arrowLeft" size={16} />
        {po ? po.id : "Purchase orders"}
      </Link>
      <h1 className="m-0 mt-2 t-h1 text-(--text-primary)">{po ? `Edit ${po.id}` : "New purchase order"}</h1>
      <p className="m-0 mt-1 t-small text-(--text-secondary)">
        {pickVendor ? "It is saved as a draft. Mark it as sent after you have sent it to the vendor." : "It is saved as a draft. The owner picks the vendor and sends it."}
      </p>

      <form noValidate onSubmit={submit} className="mt-6 grid max-w-4xl gap-4">
        <Card as="section" aria-labelledby="po-details" className="p-5">
          <h2 id="po-details" className="m-0 t-h3">
            Details
          </h2>
          <div className="mt-4 grid gap-4 min-[700px]:grid-cols-2">
            {pickVendor ? (
              <Select
                label="Vendor"
                value={values.supplierId}
                placeholder="Pick a vendor"
                error={submitted ? errors.supplierId : undefined}
                options={vendors.map((v) => ({ value: v.id, label: v.name }))}
                onChange={(supplierId) => setValues((v) => ({ ...v, supplierId }))}
              />
            ) : null}
            <DateField label="Expected delivery date" value={values.expectedOn} onChange={(expectedOn) => setValues((v) => ({ ...v, expectedOn }))} hint="Optional. The vendor's usual lead time is used when it is sent." />
          </div>
          <div className="mt-4">
            <label htmlFor="po-notes" className="block t-small-medium text-(--text-secondary)">
              Notes for the vendor
            </label>
            <textarea
              id="po-notes"
              rows={3}
              value={values.notes}
              onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
              className="mt-1 block w-full rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) px-3 py-2 font-[inherit] t-body text-(--text-primary)"
            />
          </div>
        </Card>

        <Card as="section" aria-labelledby="po-parts" className="p-5">
          <h2 id="po-parts" className="m-0 t-h3">
            Parts
          </h2>
          <div className="mt-4">
            <LinesEditor
              lines={values.lines}
              parts={parts}
              errors={submitted ? errors : { line: {} }}
              onChange={(lines) => setValues((v) => ({ ...v, lines }))}
              onAdd={() => setValues((v) => ({ ...v, lines: [...v.lines, newLine()] }))}
            />
          </div>
        </Card>

        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => void navigate(back)}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {po ? "Save changes" : "Create draft"}
          </Button>
        </div>
      </form>

      <Dialog open={guard.target !== null} onClose={guard.stay} title="Leave without saving?">
        <p className="m-0 mt-2 t-body text-(--text-secondary)">Your changes to this order will be lost.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={guard.stay}>
            Stay here
          </Button>
          <Button onClick={guard.leave}>Leave</Button>
        </div>
      </Dialog>
    </main>
  );
}

export function PurchaseOrderFormPage({ mode }: { mode: "add" | "edit" }): ReactElement {
  const { id = "" } = useParams();
  const [search] = useSearchParams();
  const query = useQuery({ ...poOptions(id), enabled: mode === "edit" });
  if (mode === "add") return <Form supplier={search.get("vendor") ?? undefined} />;
  if (query.data?.status === "draft") return <Form key={query.data.id} po={query.data} />;
  if (query.data || query.isError)
    return (
      <main id="main" tabIndex={-1} className={MAIN}>
        <h1 className="m-0 t-h1">{query.data ? "This order can't be edited" : "Couldn't load this order"}</h1>
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.data ? "Only a draft can be changed. This one has been sent." : (query.error?.message ?? "")} />
        </div>
        <Link to={`/purchase-orders/${encodeURIComponent(id)}`} className="mt-4 inline-flex min-h-(--control-md) items-center t-body-medium text-(--text-brand) no-underline">
          Back to the order
        </Link>
      </main>
    );
  return (
    <main id="main" tabIndex={-1} aria-busy="true" className={MAIN}>
      <h1 className="sr-only">Loading order</h1>
      <Skeleton className="mt-3 h-9 w-56" />
      <Skeleton className="mt-6 h-64 w-full" />
    </main>
  );
}
