export type Role = "admin" | "manager" | "store" | "mechanic" | "supplier";

export interface AuthUser {
  sub: string;
  role: Role;
  sid?: string;
}

export type LoginInput =
  | { email: string; password: string; keepSignedIn?: boolean }
  | { waPhone: string; password: string; keepSignedIn?: boolean };

export interface SendCodeInput {
  email: string;
}

export interface VerifyCodeInput {
  email: string;
  code: string;
  keepSignedIn?: boolean;
}

export interface SessionUserDto {
  id: string;
  name: string;
  role: Role;
}

export interface SessionDto {
  accessToken: string;
  user: SessionUserDto;
}

export type IssuedSession = SessionDto & {
  refresh: { token: string; expiresAt: Date; keepSignedIn: boolean };
};
