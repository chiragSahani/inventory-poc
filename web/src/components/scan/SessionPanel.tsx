import type { ReactElement } from "react";
import { timeAgo } from "../../lib/format";
import { UNDO_WINDOW_MS } from "../../lib/scan";
import { ActivityRow } from "../ui/ActivityRow";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";

export interface SessionRow {
  key: string;
  kind: "issued" | "received";
  pending: boolean;
  part: string;
  who: string;
  qty: number;
  at: number;
}

interface SessionPanelProps {
  rows: SessionRow[];
  now: number;
  onUndo: (row: SessionRow) => void;
}

function summary(rows: SessionRow[]): string {
  const issued = rows.filter((r) => r.kind === "issued" && !r.pending).length;
  const received = rows.filter((r) => r.kind === "received").length;
  const waiting = rows.filter((r) => r.pending).length;
  const base = `${issued} issued · ${received} received this session`;
  return waiting > 0 ? `${base} · ${waiting} awaiting approval` : base;
}

export function SessionPanel({ rows, now, onUndo }: SessionPanelProps): ReactElement {
  return (
    <Panel
      title="This session"
      count={rows.length}
      emptyText={rows.length === 0 ? "Nothing scanned yet today." : undefined}
      footer={rows.length > 0 ? summary(rows) : undefined}
    >
      {rows.map((r) => (
        <ActivityRow
          key={r.key}
          kind={r.kind}
          pending={r.pending}
          part={r.part}
          who={r.who}
          when={timeAgo(new Date(r.at), new Date(now))}
          qty={r.qty}
          action={
            now - r.at < UNDO_WINDOW_MS ? (
              <Button variant="tertiary" size="sm" icon="undo" aria-label={`Undo ${r.qty} × ${r.part}`} onClick={() => onUndo(r)}>
                Undo
              </Button>
            ) : null
          }
        />
      ))}
    </Panel>
  );
}
