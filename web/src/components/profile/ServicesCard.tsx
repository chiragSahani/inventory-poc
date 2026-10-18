import { useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { LABEL_SIZES, getLabelSize, setLabelSize, type LabelSizeKey } from "../../lib/labelSize";
import { isScannerBurst } from "../../lib/profile";
import { Badge, type BadgeTone } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { FIELD_FOCUS } from "../ui/fieldStyles";
import { Select } from "../ui/Select";
import { SectionCard } from "./SectionCard";

interface TileProps {
  icon: IconName;
  name: string;
  note: string;
  badge?: { tone: BadgeTone; text: string };
  children?: ReactNode;
}

function Tile({ icon, name, note, badge, children }: TileProps): ReactElement {
  return (
    <li className="flex flex-col gap-3 rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-(--well-sm) shrink-0 place-items-center rounded-(--radius-lg) bg-(--bg-subtle) text-(--text-secondary)">
          <Icon name={icon} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 flex flex-wrap items-center gap-2 t-body-medium text-(--text-primary)">
            {name}
            {badge ? <Badge tone={badge.tone}>{badge.text}</Badge> : null}
          </p>
          <p className="m-0 t-caption text-(--text-secondary)">{note}</p>
        </div>
      </div>
      {children}
    </li>
  );
}

function PrinterTile({ onTest }: { onTest: () => void }): ReactElement {
  const [size, setSize] = useState<LabelSizeKey>(() => getLabelSize().key);
  return (
    <Tile icon="printer" name="Label printer" note="Default label size for the printer on this computer.">
      <Select
        label="Label size"
        value={size}
        options={LABEL_SIZES.map((s) => ({ value: s.key, label: s.label }))}
        onChange={(v) => {
          const next = LABEL_SIZES.find((s) => s.key === v)?.key ?? "50x25";
          setLabelSize(next);
          setSize(next);
        }}
        hint="Kept in this browser. In the print window choose the same paper size, scale 100%."
      />
      <div>
        <Button variant="secondary" size="sm" icon="printer" onClick={onTest}>
          Print test label
        </Button>
      </div>
    </Tile>
  );
}

function ScannerTile(): ReactElement {
  const times = useRef<number[]>([]);
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ burst: boolean; code: string } | null>(null);

  const key = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = e.currentTarget.value.trim();
      if (code) setResult({ burst: isScannerBurst(times.current), code });
      times.current = [];
      setText("");
      return;
    }
    if (e.key.length === 1) times.current.push(performance.now());
  };
  return (
    <Tile icon="scan" name="Barcode scanner" note="Handheld USB or Bluetooth scanners work like a keyboard: they type the code and press Enter.">
      <label className="block t-small-medium text-(--text-secondary)">
        Test scanner
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={key}
          placeholder="Click here, then scan a label"
          autoComplete="off"
          className={`mt-1 block min-h-(--control-md) w-full rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) ${FIELD_FOCUS} px-3 t-mono text-(--text-primary) placeholder:text-(--text-secondary)`}
        />
      </label>
      <p role="status" className={`m-0 flex min-h-5 items-center gap-1 t-caption ${result?.burst ? "text-(--success-fg)" : "text-(--text-secondary)"}`}>
        {result?.burst ? (
          <>
            <Icon name="check" size={14} />
            Scanner detected: <span className="t-mono">{result.code}</span>
          </>
        ) : null}
        {result && !result.burst ? "That looked like typing, not a scanner. Scan a label to test." : null}
      </p>
    </Tile>
  );
}

export function ServicesCard({ onTestLabel }: { onTestLabel: () => void }): ReactElement {
  return (
    <SectionCard id="services" title="Connected services" description="What the store is connected to. Only the owner can change these.">
      <ul className="m-0 grid list-none gap-4 p-0 min-[760px]:grid-cols-2">
        <Tile icon="phone" name="WhatsApp alerts" note="Send low-stock alerts and order lists to the owner." badge={{ tone: "neutral", text: "Coming soon" }}>
          <p className="m-0 t-caption text-(--text-secondary)">Needs a Meta business account.</p>
        </Tile>
        <PrinterTile onTest={onTestLabel} />
        <ScannerTile />
      </ul>
    </SectionCard>
  );
}
