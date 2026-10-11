import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { HttpError } from "../../lib/http";
import { USERS_KEY, inviteUser, type StaffRole } from "../../lib/users";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { SegmentedControl } from "../ui/SegmentedControl";
import { TextField } from "../ui/TextField";

const emailSchema = z.email();

interface Errors {
  name?: string;
  email?: string;
}

export function AddUserDialog({ onClose }: { onClose: () => void }): ReactElement {
  const toast = useToast();
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("store");
  const [errors, setErrors] = useState<Errors>({});
  const invite = useMutation({
    mutationFn: inviteUser,
    meta: { inlineError: true },
    onSuccess: (user) => {
      void client.invalidateQueries({ queryKey: USERS_KEY });
      toast(`Invite sent to ${user.email ?? user.name}.`);
      onClose();
    },
    onError: (e) => {
      if (e instanceof HttpError && e.status === 409) {
        setErrors({ email: e.message });
        form.current?.querySelector<HTMLInputElement>("input[type='email']")?.focus();
      }
    },
  });

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Enter their full name.";
    if (!email.trim()) next.email = "Enter their email address.";
    else if (!emailSchema.safeParse(email.trim()).success) next.email = "Enter an email like name@company.com.";
    setErrors(next);
    if (next.name || next.email) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    invite.mutate({ name: name.trim(), email: email.trim(), role });
  };
  const failed = invite.isError && !(invite.error instanceof HttpError && invite.error.status === 409);

  return (
    <Dialog open onClose={onClose} title="Add user">
      <form ref={form} noValidate onSubmit={submit} className="mt-2 grid gap-5">
        <p className="m-0 t-body text-(--text-secondary)">They get an email with a link to set their password.</p>
        {failed ? <Alert bare message={invite.error.message} /> : null}
        <TextField
          label="Full name"
          requiredMark
          required
          autoComplete="off"
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Email"
          type="email"
          requiredMark
          required
          autoComplete="off"
          value={email}
          error={errors.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div>
          <p className="m-0 mb-1 t-small-medium text-(--text-secondary)" aria-hidden="true">
            Role
          </p>
          <SegmentedControl
            label="Role"
            block
            value={role}
            onChange={setRole}
            options={[
              { value: "store", label: "Storekeeper" },
              { value: "manager", label: "Manager" },
            ]}
          />
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon="mail" loading={invite.isPending}>
            Send invite
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
