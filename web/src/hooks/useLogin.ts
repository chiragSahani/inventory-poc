import { useMutation, type UseMutationResult } from "@tanstack/react-query";
import type { Session } from "../lib/auth";

export interface Credentials {
  email: string;
  password: string;
}

export type LoginFailure =
  { kind: "wrong"; triesLeft: number | null } | { kind: "locked"; retryAfter: number } | { kind: "offline" };

export class LoginError extends Error {
  readonly failure: LoginFailure;

  constructor(failure: LoginFailure) {
    super(failure.kind);
    this.failure = failure;
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function login(body: Credentials): Promise<Session> {
  let res: Response;
  try {
    res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
  } catch {
    throw new LoginError({ kind: "offline" });
  }
  const data = await readJson(res);
  if (res.ok) return data as unknown as Session;
  if (res.status === 401) {
    const triesLeft = typeof data.triesLeft === "number" ? data.triesLeft : null;
    throw new LoginError({ kind: "wrong", triesLeft });
  }
  if (res.status === 429) {
    const retryAfter = typeof data.retryAfter === "number" ? data.retryAfter : 60;
    throw new LoginError({ kind: "locked", retryAfter });
  }
  throw new LoginError({ kind: "offline" });
}

export function useLogin(): UseMutationResult<Session, LoginError, Credentials> {
  return useMutation<Session, LoginError, Credentials>({ mutationFn: login });
}
