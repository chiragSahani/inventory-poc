import { useState, type ReactElement } from "react";
import type { StaffRole, UserRow } from "../../lib/users";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { SegmentedControl } from "../ui/SegmentedControl";

interface RoleDialogProps {
  user: UserRow;
  saving: boolean;
  onCancel: () => void;
  onSave: (role: StaffRole) => void;
}

export function RoleDialog({ user, saving, onCancel, onSave }: RoleDialogProps): ReactElement {
  const [role, setRole] = useState<StaffRole>(user.role === "manager" ? "manager" : "store");
  return (
    <Dialog open onClose={onCancel} title={`Change role for ${user.name}`}>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">
        Managers approve requests with the owner. Storekeepers scan, issue and receive parts.
      </p>
      <p className="m-0 mt-5 mb-1 t-small-medium text-(--text-secondary)" aria-hidden="true">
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
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button loading={saving} onClick={() => onSave(role)}>
          Save role
        </Button>
      </div>
    </Dialog>
  );
}
