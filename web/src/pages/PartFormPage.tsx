import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HttpError } from "../lib/http";
import { DEFAULT_PARAMS, codeTaken, createPart, nextCodeOptions, partOptions, partsListOptions, updatePart, type Part } from "../lib/parts";
import {
  CODE_RE,
  changedBody,
  clearDraft,
  createBody,
  emptyValues,
  isDirty,
  loadDraft,
  saveDraft,
  validate,
  valuesFromPart,
  type PartValues,
} from "../lib/partEditor";
import { vendorsOptions } from "../lib/vendors";
import { useToast } from "../components/Toast";
import { BarcodeCard } from "../components/partForm/BarcodeCard";
import { BasicsCard, ClassificationCard, StockCard, SuppliersCard } from "../components/partForm/Cards";
import { ImagesCard } from "../components/partForm/ImagesCard";
import { useUnsavedGuard } from "../components/partForm/useUnsavedGuard";
import type { FormApi } from "../components/partForm/form";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Dialog } from "../components/ui/Dialog";
import { Icon } from "../components/ui/Icon";
import { Skeleton } from "../components/ui/Skeleton";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8";
const CHECK_DELAY_MS = 300;
const DRAFT_DELAY_MS = 600;

function Back({ to, children }: { to: string; children: string }): ReactElement {
  return (
    <Link to={to} className="inline-flex min-h-(--control-md) items-center gap-1 t-callout font-semibold text-(--text-brand) no-underline">
      <Icon name="arrowLeft" size={16} />
      {children}
    </Link>
  );
}

interface ViewProps {
  part?: Part;
  /** A scanned code that had no part: the new part starts with this code. */
  code?: string;
}

function PartForm({ part, code }: ViewProps): ReactElement {
  const mode = part ? "edit" : "add";
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const suggested = useQuery({ ...nextCodeOptions(), enabled: mode === "add" }).data?.code ?? "";
  const categories = useQuery(partsListOptions(DEFAULT_PARAMS, 1)).data?.categories ?? [];
  const vendors = (useQuery(vendorsOptions()).data?.items ?? []).filter((v) => !v.blacklisted);

  const [baseline] = useState<PartValues>(() => (part ? valuesFromPart(part) : { ...emptyValues, code: code ?? "" }));
  const [restored] = useState<PartValues | null>(() => (mode === "add" && !code ? loadDraft() : null));
  const [values, setValues] = useState<PartValues>(restored ?? baseline);
  const [showRestored, setShowRestored] = useState(restored !== null);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [taken, setTaken] = useState(false);
  const [printAfter, setPrintAfter] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // The code is made for the person until they type one; clearing the box then leaves it empty rather than snapping back.
  const [codeEdited, setCodeEdited] = useState(values.code !== "");
  const shownCode = codeEdited || mode === "edit" ? values.code : suggested;
  const current: PartValues = { ...values, code: shownCode };
  const errors = validate(current, mode, taken);
  const dirty = isDirty(baseline, values);
  const guard = useUnsavedGuard(dirty);
  const back = part ? `/parts/${encodeURIComponent(part.sku)}` : "/parts";

  // The code is checked as it is typed. The suggested code is not: the server hands it out when the part is saved.
  useEffect(() => {
    const typed = values.code.trim();
    if (mode !== "add" || !CODE_RE.test(typed) || typed === suggested) return;
    let stale = false;
    const timer = setTimeout(() => void codeTaken(typed).then((t) => !stale && setTaken(t), () => undefined), CHECK_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
      setTaken(false);
    };
  }, [values.code, suggested, mode]);

  // A new part is saved as a draft while it is typed, so closing the tab loses nothing.
  useEffect(() => {
    if (mode !== "add" || !isDirty(baseline, values)) return;
    const timer = setTimeout(() => saveDraft(values), DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [values, baseline, mode]);

  const save = useMutation<Part, HttpError, void>({
    mutationFn: () =>
      part ? updatePart(part.sku, changedBody(baseline, current)) : createPart(createBody(current, suggested)),
    onSuccess: (done) => {
      clearDraft();
      void client.invalidateQueries({ queryKey: ["parts"] });
      toast(part ? "Changes saved" : `Added ${done.name}`);
      void navigate(`/parts/${encodeURIComponent(done.sku)}`, { state: { justAdded: !part && printAfter } });
    },
    onError: (err) => {
      if (err.status === 409) setTaken(true);
      setProblem(err.message);
    },
  });

  const form: FormApi = {
    values: current,
    errors: Object.fromEntries(Object.entries(errors).filter(([k]) => submitted || touched.has(k) || (k === "code" && taken))),
    set: (key, value) => {
      if (key === "code") setCodeEdited(true);
      setValues((v) => ({ ...v, [key]: value }));
    },
    blur: (field) => () => setTouched((t) => new Set(t).add(field)),
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setSubmitted(true);
    setProblem(null);
    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    if (part && Object.keys(changedBody(baseline, current)).length === 0) {
      void navigate(back);
      return;
    }
    save.mutate();
  };

  const saveDraftNow = (): void => {
    saveDraft(values);
    toast("Draft saved. It comes back when you add a part.");
    void navigate("/parts");
  };
  const discard = (): void => {
    if (mode === "add") clearDraft();
    void navigate(back);
  };
  const startFresh = (): void => {
    clearDraft();
    setValues(baseline);
    setCodeEdited(baseline.code !== "");
    setShowRestored(false);
  };

  return (
    <main id="main" tabIndex={-1} className={MAIN}>
      <Back to={back}>{part ? part.name : "Back to parts"}</Back>
      <h1 className="m-0 mt-2 t-title text-(--text-primary)">{part ? "Edit part" : "Add new part"}</h1>
      <p className="m-0 mt-1 t-body text-(--text-secondary)">
        {part ? "Change the details. The stock count changes when you receive, issue or count." : "Fill in what you know. You can add the rest later."}
      </p>

      <form ref={formRef} noValidate onSubmit={submit} className="mt-6">
        <div className="grid gap-4">
          {showRestored ? (
            <Alert
              bare
              tone="info"
              message="We brought back your unfinished part."
              actions={
                <Button variant="tertiary" size="sm" onClick={startFresh}>
                  Start fresh
                </Button>
              }
            />
          ) : null}
          {problem ? <Alert bare message={problem} /> : null}
        </div>

        <div className="mt-4 grid items-start gap-4 min-[1100px]:grid-cols-[1fr_380px]">
          <div className="grid gap-4">
            <BasicsCard form={form} />
            <ClassificationCard form={form} categories={categories} />
            <StockCard form={form} mode={mode} />
          </div>
          <div className="grid gap-4">
            <ImagesCard ids={values.imageIds} onChange={(ids) => form.set("imageIds", ids)} />
            <SuppliersCard form={form} vendors={vendors} />
            <BarcodeCard form={form} mode={mode} code={shownCode} printAfter={printAfter} onPrintAfter={setPrintAfter} />
          </div>
        </div>

        <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-(--border-subtle) bg-(--bg-surface) px-4 py-3 min-[900px]:-mx-6 min-[900px]:px-6 max-[899px]:bottom-[calc(var(--control-lg)+env(safe-area-inset-bottom))]">
          <Button variant="secondary" onClick={() => (dirty ? setDiscarding(true) : discard())}>
            Discard
          </Button>
          {mode === "add" ? (
            <Button variant="tertiary" disabled={!dirty} onClick={saveDraftNow}>
              Save as draft
            </Button>
          ) : null}
          <Button type="submit" loading={save.isPending}>
            {part ? "Save changes" : "Add part"}
          </Button>
        </div>
      </form>

      <Dialog open={discarding} onClose={() => setDiscarding(false)} title="Throw away your changes?">
        <p className="m-0 mt-2 t-body text-(--text-secondary)">What you typed on this page will be lost.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setDiscarding(false)}>
            Keep editing
          </Button>
          <Button variant="destructive" onClick={discard}>
            Discard
          </Button>
        </div>
      </Dialog>
      <Dialog open={guard.target !== null} onClose={guard.stay} title="Leave without saving?">
        <p className="m-0 mt-2 t-body text-(--text-secondary)">
          {mode === "add" ? "Your unfinished part is kept as a draft in this browser." : "Your changes to this part will be lost."}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={guard.stay}>
            Stay here
          </Button>
          <Button
            onClick={() => {
              if (mode === "add") saveDraft(values);
              guard.leave();
            }}
          >
            Leave
          </Button>
        </div>
      </Dialog>
    </main>
  );
}

export function PartFormPage({ mode }: { mode: "add" | "edit" }): ReactElement {
  const { sku = "" } = useParams();
  const [search] = useSearchParams();
  const query = useQuery({ ...partOptions(sku), enabled: mode === "edit" });
  if (mode === "add") return <PartForm code={search.get("code") ?? undefined} />;
  if (query.data) return <PartForm key={query.data.sku} part={query.data} />;
  if (query.isError)
    return (
      <main id="main" tabIndex={-1} className={MAIN}>
        <Back to="/parts">Back to parts</Back>
        <h1 className="m-0 mt-2 t-title">Couldn't load this part</h1>
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      </main>
    );
  return (
    <main id="main" tabIndex={-1} aria-busy="true" className={MAIN}>
      <Back to="/parts">Back to parts</Back>
      <h1 className="sr-only">Loading part</h1>
      <Skeleton className="mt-3 h-9 w-72 max-w-full" />
      <Skeleton className="mt-6 h-64 w-full" />
    </main>
  );
}
