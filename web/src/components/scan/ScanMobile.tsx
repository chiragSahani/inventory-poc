import { useState, type FormEvent, type ReactElement } from "react";
import type { Scan } from "../../hooks/useScan";
import { useHasCamera } from "../../hooks/useHasCamera";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { EmptyState } from "../ui/EmptyState";
import { IconButton } from "../ui/IconButton";
import { SegmentedControl } from "../ui/SegmentedControl";
import { TextField } from "../ui/TextField";
import { CameraView } from "./CameraView";
import { PoScope } from "./PoScope";
import { PartCard } from "./PartCard";
import { ScanFeedback } from "./ScanFeedback";
import { SessionPanel } from "./SessionPanel";

const ABOVE_TABS = "bottom-[calc(var(--control-lg)+env(safe-area-inset-bottom))]";

// Phone layout: the camera fills the screen, the result is a sheet above the tab bar so every action
// is in the bottom half, and a code can still be typed from a sheet.
export function ScanMobile({ scan }: { scan: Scan }): ReactElement {
  const { allowed, mode, session, lookup } = scan;
  const hasCamera = useHasCamera();
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const sheetOpen = lookup.kind !== "idle";

  const submitTyped = (e: FormEvent): void => {
    e.preventDefault();
    const code = draft.trim();
    if (!code) return;
    setTyping(false);
    setDraft("");
    void scan.submitCode(code);
  };

  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex min-h-dvh flex-col pb-[calc(var(--control-lg)+env(safe-area-inset-bottom))]"
    >
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-(--border-subtle) bg-(--bg-surface) pt-[env(safe-area-inset-top)] pr-2 pl-4">
        <h1 className="m-0 t-h3 text-(--text-primary)">Scan</h1>
        <Button variant="tertiary" icon="keyboard" onClick={() => setTyping(true)}>
          Type a code instead
        </Button>
      </header>

      {!sheetOpen && allowed.length > 1 && mode ? (
        <div className="border-b border-(--border-subtle) bg-(--bg-surface) p-3">
          <SegmentedControl
            label="Mode"
            block
            value={mode}
            onChange={scan.changeMode}
            options={[
              { value: "issue", label: "Issue · stock out", icon: "arrowUp" },
              { value: "receive", label: "Receive · stock in", icon: "arrowDown" },
            ]}
          />
        </div>
      ) : null}

      <section aria-label="Camera" className="h-[45dvh] shrink-0 bg-(--bg-inverse)">
        {hasCamera === true ? <CameraView variant="fill" onCode={(c) => void scan.submitCode(c)} /> : null}
        {hasCamera === false ? (
          <div className="grid size-full place-items-center bg-(--bg-surface)">
            <EmptyState
              icon="camera"
              title="No camera found"
              text="Use Type a code instead, or a handheld scanner."
            />
          </div>
        ) : null}
      </section>

      {scan.poId ? (
        <div className="p-4 pb-0">
          <PoScope id={scan.poId} />
        </div>
      ) : null}
      {session.rows.length > 0 ? (
        <div className="p-4">
          <SessionPanel rows={session.rows} now={scan.now} onUndo={(row) => void session.undoRow(row)} />
        </div>
      ) : null}
      {sheetOpen ? <div aria-hidden="true" className="h-[55dvh] shrink-0" /> : null}

      {sheetOpen ? (
        <section
          aria-label="Scan result"
          className={`fixed inset-x-0 z-30 max-h-[65dvh] overflow-y-auto rounded-t-(--radius-2xl) bg-(--bg-surface) p-4 shadow-e2 ${ABOVE_TABS}`}
        >
          <div className="flex items-center justify-between gap-3">
            {allowed.length > 1 && mode ? (
              <div className="flex-1">
                <SegmentedControl
                  label="Mode"
                  block
                  value={mode}
                  onChange={scan.changeMode}
                  options={[
                    { value: "issue", label: "Issue", icon: "arrowUp" },
                    { value: "receive", label: "Receive", icon: "arrowDown" },
                  ]}
                />
              </div>
            ) : (
              <span />
            )}
            <IconButton label="Close" icon="close" onClick={scan.dismiss} />
          </div>
          <div className="mt-4">
            <PartCard
              sheet
              lookup={lookup}
              mode={mode}
              qty={scan.qty}
              onQty={scan.setQty}
              mechanics={scan.mechanics}
              who={scan.who}
              onWho={scan.onWho}
              otherName={scan.otherName}
              onOtherName={scan.setOtherName}
              saving={session.saving}
              saveError={session.error}
              onConfirm={() => void scan.confirm()}
              onTryAgain={scan.tryAgain}
              onAddPart={scan.onAddPart}
              readOnly={!scan.canScan}
              onSwitchToReceive={scan.onSwitchToReceive}
              onReorder={scan.onReorder}
              reorder={scan.reorder}
            />
          </div>
        </section>
      ) : null}

      <Dialog open={typing} onClose={() => setTyping(false)} title="Type a code" placement="bottom">
        {typing ? (
          <form onSubmit={submitTyped} className="mt-4 grid gap-4">
            <TextField
              label="Part code"
              size="lg"
              mono
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="e.g. ACC-BP-1042"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button size="lg" type="submit" className="w-full">
              Look up
            </Button>
          </form>
        ) : null}
      </Dialog>
      <ScanFeedback scan={scan} position="top" />
    </main>
  );
}
