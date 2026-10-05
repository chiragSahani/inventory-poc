import { useState, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HttpError } from "../../lib/http";
import { whenOf } from "../../lib/format";
import { SESSIONS_KEY, signOutOthers, signOutSession, type Session } from "../../lib/profile";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { SectionCard } from "./SectionCard";

const ACTIVE_MS = 5 * 60 * 1000;

function Activity({ session, now }: { session: Session; now: number }): ReactElement {
  const active = session.current || now - new Date(session.lastActiveAt).getTime() < ACTIVE_MS;
  if (active) {
    return (
      <span className="inline-flex items-center gap-1 t-footnote text-(--success-fg)">
        <span aria-hidden="true" className="size-2 rounded-full bg-(--success-fg)" />
        Active now
      </span>
    );
  }
  return <span className="t-footnote text-(--text-secondary)">Last active {whenOf(session.lastActiveAt)}</span>;
}

export function SessionsCard({ sessions }: { sessions: Session[] }): ReactElement {
  const client = useQueryClient();
  const toast = useToast();
  const [problem, setProblem] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const others = sessions.filter((s) => !s.current);

  const refresh = (): Promise<void> => client.invalidateQueries({ queryKey: SESSIONS_KEY });
  const fail = (err: unknown): void => setProblem(err instanceof HttpError ? err.message : "Couldn't sign that device out. Please try again.");
  const one = useMutation({
    mutationFn: (s: Session) => signOutSession(s.id),
    onMutate: () => setProblem(null),
    onSuccess: async (_d, s) => {
      toast(`Signed out ${s.device}`);
      await refresh();
    },
    onError: fail,
  });
  const all = useMutation({
    mutationFn: signOutOthers,
    onMutate: () => setProblem(null),
    onSuccess: async () => {
      toast("Signed out of all other devices");
      await refresh();
    },
    onError: fail,
  });

  return (
    <SectionCard
      id="sessions"
      title="Sessions"
      description="The devices signed in to your account. Sign out any you don't recognise."
      footer={
        <Button variant="secondary" disabled={others.length === 0} loading={all.isPending} onClick={() => all.mutate()}>
          Sign out of all other devices
        </Button>
      }
    >
      {problem ? <Alert bare message={problem} /> : null}
      <ul aria-label="Signed-in devices" className={`m-0 list-none divide-y divide-(--border-subtle) p-0 ${problem ? "mt-4" : ""}`}>
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="grid size-(--well-sm) shrink-0 place-items-center rounded-(--radius-lg) bg-(--bg-subtle) text-(--text-secondary)">
              <Icon name={s.kind === "mobile" ? "phone" : "desktop"} size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="m-0 flex flex-wrap items-center gap-2 t-callout font-semibold text-(--text-primary)">
                {s.device}
                {s.current ? <Badge tone="info">This device</Badge> : null}
              </p>
              <p className="m-0 flex flex-wrap items-center gap-x-2">
                <Activity session={s} now={now} />
                {s.ip ? <span className="t-footnote t-mono text-(--text-secondary)">{s.ip}</span> : null}
              </p>
            </div>
            {s.current ? null : (
              <Button variant="ghost" size="sm" aria-label={`Sign out ${s.device}`} loading={one.isPending && one.variables?.id === s.id} onClick={() => one.mutate(s)}>
                Sign out
              </Button>
            )}
          </li>
        ))}
        {sessions.length === 0 ? <li className="py-3 t-callout text-(--text-secondary)">No devices are signed in.</li> : null}
      </ul>
    </SectionCard>
  );
}
