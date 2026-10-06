import type { ReactElement } from "react";
import type { Scan } from "../../hooks/useScan";
import { ModeSwitch } from "./ModeSwitch";
import { PoScope } from "./PoScope";
import { PartCard } from "./PartCard";
import { ScanFeedback } from "./ScanFeedback";
import { ScannerCard } from "./ScannerCard";
import { SessionPanel } from "./SessionPanel";

export function ScanDesktop({ scan }: { scan: Scan }): ReactElement {
  const { allowed, mode, session } = scan;
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-8 pt-8 pb-12">
      <header>
        <h1 className="m-0 t-h1 text-(--text-primary)">Scan</h1>
        <p className="m-0 mt-1 t-small text-(--text-secondary)">{mode === "receive" ? "Booking stock in. Scan each part as it arrives." : "Booking stock out. Scan each part as it leaves the store."}</p>
      </header>
      {mode ? (
        <div className="mt-6">
          <ModeSwitch mode={mode} allowed={allowed} onChange={scan.changeMode} />
        </div>
      ) : null}

      {scan.poId ? (
        <div className="mt-6">
          <PoScope id={scan.poId} />
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6">
        <ScannerCard
          fieldRef={scan.fieldRef}
          value={scan.text}
          onValue={scan.setText}
          onSubmit={(c) => void scan.submitCode(c)}
          listening={scan.listeningField}
          mode={mode}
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
          readOnly={!scan.canScan}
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
