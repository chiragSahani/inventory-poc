export type Role = "admin" | "manager" | "store" | "mechanic" | "supplier";

export interface AuthUser {
  sub: string;
  role: Role;
}

export type LoginInput =
  { email: string; password: string } | { waPhone: string; password: string };

export interface SendCodeInput {
  email: string;
}

export interface VerifyCodeInput {
  email: string;
  code: string;
}

export interface LoginResultDto {
  token: string;
  user: { name: string; role: Role };
}
