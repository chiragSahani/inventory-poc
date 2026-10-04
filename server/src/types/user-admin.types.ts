import type { Role } from "./auth.types.js";

export type UserStatus = "active" | "invited" | "disabled";

export interface UserDto {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  status: UserStatus;
  lastActiveAt: string | null;
}

export type StaffRole = "manager" | "store";

export interface DirectoryQuery {
  role?: StaffRole | "mechanic";
  q?: string;
  status?: "active";
}

export interface InviteInput {
  name: string;
  email: string;
  role: StaffRole;
}

export interface UserChanges {
  role?: StaffRole;
  disabled?: boolean;
}
