import { queryOptions } from "@tanstack/react-query";
import type { Role } from "./auth";
import { getJson, sendJson } from "./http";

export type UserStatus = "active" | "invited" | "disabled";
export type StaffRole = "manager" | "store";
export type RoleFilter = "all" | StaffRole;

export interface UserRow {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  status: UserStatus;
  lastActiveAt: string | null;
}

export interface UserList {
  items: UserRow[];
  totals: { all: number; manager: number; store: number };
}

export type UserAction = "role" | "reset" | "disable" | "enable";

export const USERS_KEY = ["users"] as const;

export const usersOptions = (role: RoleFilter, q: string) =>
  queryOptions({
    queryKey: [...USERS_KEY, role, q],
    queryFn: () => {
      const params = new URLSearchParams();
      if (role !== "all") params.set("role", role);
      if (q) params.set("q", q);
      return getJson<UserList>(`/api/users?${params}`);
    },
  });

export const inviteUser = (body: { name: string; email: string; role: StaffRole }): Promise<UserRow> =>
  sendJson("/api/users/invite", "POST", body);

export const resendLink = (id: string): Promise<{ message: string }> =>
  sendJson(`/api/users/${encodeURIComponent(id)}/resend`, "POST", {});

export const updateUser = (
  id: string,
  changes: { role?: StaffRole; disabled?: boolean },
): Promise<{ user: UserRow; message: string }> => sendJson(`/api/users/${encodeURIComponent(id)}`, "PATCH", changes);

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Owner",
  manager: "Manager",
  store: "Storekeeper",
  mechanic: "Customer",
  supplier: "Supplier",
};

// What the More menu offers on a row. Nothing on your own row, and nothing on the owner's:
// there is only ever one owner, who can't be demoted or disabled.
export function userActions(user: UserRow, myId: string): UserAction[] {
  if (user.id === myId || user.role === "admin") return [];
  const actions: UserAction[] = ["role"];
  if (user.status === "active") actions.push("reset");
  actions.push(user.status === "disabled" ? "enable" : "disable");
  return actions;
}
