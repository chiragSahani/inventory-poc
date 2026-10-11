import { useState, type FormEvent, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_PARAMS, partsListOptions } from "../../lib/parts";
import { CADENCE_WORDS, COUNTS_KEY, SCOPE_LABEL, createCount, isOfflineError, type NewAction, type CreateBody, type ScopeType } from "../../lib/stockCounts";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";

interface Props {
  open: boolean;
  /** Start with this class chosen, from the "due" prompt. */
  abc?: "A" | "B" | "C";
  onClose: () => void;
  /** Keeps the request to send when the connection is back. */
  onQueue: (a: NewAction) => void;
}

export function CreateCountDialog(props: Props): ReactElement {
  return (
    <Dialog open={props.open} onClose={props.onClose} title="New stock count">
      {props.open ? <Form {...props} /> : null}
    </Dialog>
  );
}

function Form({ abc, onClose, onQueue }: Props): ReactElement {
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();
  const categories = useQuery(partsListOptions(DEFAULT_PARAMS, 1)).data?.categories ?? [];
  const [type, setType] = useState<ScopeType>(abc ? "abc" : "location");
  const [value, setValue] = useState(abc ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const needsValue = type !== "random";

  const body: CreateBody = { scope: { type, ...(needsValue ? { value: value.trim() } : {}) } };
  const waitForConnection = (): void => {
    onQueue({ kind: "create", body, label: needsValue ? `${SCOPE_LABEL[type]} ${value.trim()}` : SCOPE_LABEL[type] });
    toast("You are offline. The count starts when you are back online.");
    onClose();
  };

  const create = useMutation({
    mutationFn: () => createCount(body),
    meta: { inlineError: true },
    onSuccess: (c) => {
      void client.invalidateQueries({ queryKey: COUNTS_KEY });
      onClose();
      void navigate(`/stock-counts/${encodeURIComponent(c.id)}`);
    },
    onError: (e) => (isOfflineError(e) ? waitForConnection() : setProblem(e.message)),
  });

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (needsValue && !value.trim()) return setProblem("Say which one to count.");
    setProblem(null);
    if (!navigator.onLine) return waitForConnection();
    create.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="mt-2 grid gap-4">
      <Select
        label="What do you want to count?"
        value={type}
        options={(Object.keys(SCOPE_LABEL) as ScopeType[]).map((t) => ({ value: t, label: SCOPE_LABEL[t] }))}
        onChange={(v) => {
          setType(v as ScopeType);
          setValue("");
          setProblem(null);
        }}
      />
      {type === "location" ? <TextField label="Rack or bin" value={value} onChange={(e) => setValue(e.target.value)} hint="For example R2-B4." mono autoComplete="off" /> : null}
      {type === "category" ? <Select label="Category" value={value} placeholder="Pick a category" options={categories.map((c) => ({ value: c, label: c }))} onChange={setValue} /> : null}
      {type === "abc" ? (
        <Select
          label="Class"
          value={value}
          placeholder="Pick a class"
          hint="A parts are the ones that matter most: count them often."
          options={(["A", "B", "C"] as const).map((c) => ({ value: c, label: `Class ${c}, ${CADENCE_WORDS[c]}` }))}
          onChange={setValue}
        />
      ) : null}
      {type === "random" ? <p className="m-0 t-body text-(--text-secondary)">Twenty parts are picked at random. Good for a quick spot check.</p> : null}
      {problem ? <Alert bare message={problem} /> : null}
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Start count
        </Button>
      </div>
    </form>
  );
}
