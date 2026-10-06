import type { ReactElement } from "react";
import { formatRelative } from "../../lib/format";
import { UNDO_WINDOW_MS } from "../../lib/scan";
import { ActivityRow } from "../ui/ActivityRow";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";

export interface SessionRow {
  key: string;
  kind: "issued" | "received";
  pending: boolean;
  sync?: "queued" | "failed";
  sku: string;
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

function rowAction(row: SessionRow, now: number, onUndo: (row: SessionRow) => void): ReactElement | null {
  if (row.sync) {
    const label = row.sync === "queued" ? "Remove" : "Dismiss";
    return (
      <Button variant="tertiary" size="sm" aria-label={`${label} ${row.qty} × ${row.part}`} onClick={() => onUndo(row)}>
        {label}
      </Button>
    );
  }
  if (now - row.at >= UNDO_WINDOW_MS) return null;
  // Stock that was added is taken back by the approver's Undo on the Requests screen, not from here.
  if (row.kind === "received" && !row.pending) return null;
  return (
    <Button variant="tertiary" size="sm" icon="undo" aria-label={`Undo ${row.qty} × ${row.part}`} onClick={() => onUndo(row)}>
      Undo
    </Button>
  );
}

function summary(rows: SessionRow[]): string {
  const issued = rows.filter((r) => r.kind === "issued" && !r.pending && !r.sync).length;
  const received = rows.filter((r) => r.kind === "received" && !r.pending && !r.sync).length;
  const waiting = rows.filter((r) => r.pending).length;
  const unsynced = rows.filter((r) => r.sync === "queued").length;
  const extra = [
    waiting > 0 ? `${waiting} awaiting approval` : "",
    unsynced > 0 ? `${unsynced} waiting to sync` : "",
  ].filter(Boolean);
  return [`${issued} issued · ${received} received today`, ...extra].join(" · ");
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
          sync={r.sync}
          part={r.part}
          who={r.who}
          when={formatRelative(new Date(r.at), new Date(now))}
          qty={r.qty}
          action={rowAction(r, now, onUndo)}
        />
      ))}
    </Panel>
  );
}
