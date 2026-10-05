import { useState, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { signOut } from "../../lib/auth";
import { HttpError } from "../../lib/http";
import { deleteMyAccount, transferOwner } from "../../lib/profile";
import { usersOptions } from "../../lib/users";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";
import { SectionCard } from "./SectionCard";

type Open = "transfer" | "delete" | null;

export function DangerCard(): ReactElement {
  const toast = useToast();
  const [open, setOpen] = useState<Open>(null);
  const people = useQuery(usersOptions("all", "")).data;
  const owners = people?.items.filter((u) => u.role === "admin" && u.status === "active").length ?? 0;
  const managers = people?.items.filter((u) => u.role === "manager" && u.status === "active") ?? [];
  const onlyOwner = owners <= 1;

  return (
    <SectionCard id="danger" tone="danger" title="Danger zone" description="These change who owns the store, or end your access.">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 basis-64 flex-1">
            <p className="m-0 t-callout font-semibold text-(--text-primary)">Transfer the owner role</p>
            <p className="m-0 t-footnote text-(--text-secondary)">Hand the store to an active manager. You become a manager and everyone is signed out.</p>
          </div>
          <Button variant="secondary" disabled={managers.length === 0} onClick={() => setOpen("transfer")}>
            Transfer owner role
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-subtle) pt-4">
          <div className="min-w-0 basis-64 flex-1">
            <p className="m-0 t-callout font-semibold text-(--text-primary)">Delete my account</p>
            <p id="delete-note" className="m-0 t-footnote text-(--text-secondary)">
              {onlyOwner ? "You are the only owner, so you can't delete your account. Transfer the owner role first." : "Ends your access to the app."}
            </p>
          </div>
          <Button variant="destructive" disabled={onlyOwner} aria-describedby="delete-note" onClick={() => setOpen("delete")}>
            Delete my account
          </Button>
        </div>
      </div>

      <Dialog open={open === "transfer"} onClose={() => setOpen(null)} title="Transfer the owner role">
        {open === "transfer" ? (
          <TransferForm
            managers={managers.map((m) => ({ value: m.id, label: m.name }))}
            onClose={() => setOpen(null)}
            onDone={(name) => {
              toast(`${name} is now the owner. Please sign in again.`);
              void signOut();
            }}
          />
        ) : null}
      </Dialog>
      <Dialog open={open === "delete"} onClose={() => setOpen(null)} title="Delete your account?">
        {open === "delete" ? (
          <DeleteForm
            onClose={() => setOpen(null)}
            onDone={() => {
              toast("Your account was deleted.");
              void signOut();
            }}
          />
        ) : null}
      </Dialog>
    </SectionCard>
  );
}

function TransferForm({ managers, onClose, onDone }: { managers: { value: string; label: string }[]; onClose: () => void; onDone: (name: string) => void }): ReactElement {
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const go = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await transferOwner({ userId, password });
      onDone(managers.find((m) => m.value === userId)?.label ?? "The manager");
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't transfer the role. Please try again.");
      setBusy(false);
    }
  };
  return (
    <>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">The new owner can see and change everything. You will be a manager, and you will be signed out.</p>
      {problem ? <Alert bare message={problem} /> : null}
      <div className="mt-4 grid gap-4">
        <Select label="New owner" value={userId} placeholder="Choose a manager" options={managers} onChange={setUserId} />
        <TextField label="Your password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" hint="To make sure it is you." />
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="destructive" loading={busy} disabled={userId === "" || password === ""} onClick={() => void go()}>
          Transfer owner role
        </Button>
      </div>
    </>
  );
}

function DeleteForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }): ReactElement {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const go = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await deleteMyAccount();
      onDone();
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't delete the account. Please try again.");
      setBusy(false);
    }
  };
  return (
    <>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">This removes your access. Your past approvals and stock movements stay in the records under your name.</p>
      {problem ? <Alert bare message={problem} /> : null}
      <TextField className="mt-4" label="Type DELETE to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="destructive" loading={busy} disabled={typed !== "DELETE"} onClick={() => void go()}>
          Delete account
        </Button>
      </div>
    </>
  );
}
