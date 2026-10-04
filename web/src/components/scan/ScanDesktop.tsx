import type { ReactElement } from "react";
import type { Scan } from "../../hooks/useScan";
import { Badge } from "../ui/Badge";
import { SegmentedControl } from "../ui/SegmentedControl";
import { PoScope } from "./PoScope";
import { PartCard } from "./PartCard";
import { ScanFeedback } from "./ScanFeedback";
import { ScannerCard } from "./ScannerCard";
import { SessionPanel } from "./SessionPanel";

export function ScanDesktop({ scan }: { scan: Scan }): ReactElement {
  const { allowed, mode, session } = scan;
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-6 pt-8 pb-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-title text-(--text-primary)">Scan</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">Scan with the handheld scanner, the camera, or type a code.</p>
        </div>
        {allowed.length > 1 && mode ? (
          <SegmentedControl
            label="Mode"
            size="lg"
            value={mode}
            onChange={scan.changeMode}
            options={[
              { value: "issue", label: "Issue", icon: "arrowUp" },
              { value: "receive", label: "Receive", icon: "arrowDown" },
            ]}
          />
        ) : null}
        {allowed.length === 1 ? <Badge tone="neutral">Receive stock</Badge> : null}
      </header>

      {scan.poId ? (
        <div className="mt-6">
          <PoScope id={scan.poId} />
        </div>
      ) : null}

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6">
        <ScannerCard
          fieldRef={scan.fieldRef}
          value={scan.text}
          onValue={scan.setText}
          onSubmit={(c) => void scan.submitCode(c)}
          listening={scan.listeningField}
        />
        <PartCard
          lookup={scan.lookup}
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
          onSwitchToReceive={scan.onSwitchToReceive}
          onReorder={scan.onReorder}
          reorder={scan.reorder}
        />
      </div>

      {mode ? (
        <div className="mt-6">
          <SessionPanel rows={session.rows} now={scan.now} onUndo={(row) => void session.undoRow(row)} />
        </div>
      ) : null}
      <ScanFeedback scan={scan} position="bottom" />
    </main>
  );
}
