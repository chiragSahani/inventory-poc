import { useMemo, type ReactElement } from "react";
import { useBwip, type Bwip } from "../../lib/bwip";
import type { LabelSizeKey } from "../../lib/labelSize";

interface BarcodeLabelProps {
  code: string;
  name: string;
  size?: LabelSizeKey;
}

// Written out in full so Tailwind finds them: the paper, the QR code and the name each scale with the label.
const BY_SIZE: Record<LabelSizeKey, { paper: string; qr: string; name: string }> = {
  "50x25": { paper: "h-[25mm] w-[50mm]", qr: "[&>svg]:size-[16mm]", name: "text-[8pt]" },
  "38x25": { paper: "h-[25mm] w-[38mm]", qr: "[&>svg]:size-[14mm]", name: "text-[7pt]" },
  "75x50": { paper: "h-[50mm] w-[75mm]", qr: "[&>svg]:size-[32mm]", name: "text-[12pt]" },
};

// The barcode is drawn from the part code, which only has letters, numbers, dot, dash and underscore.
// Anything else gets no barcode rather than markup built from odd text.
const SAFE = /^[A-Za-z0-9._-]{1,64}$/;

export function barcodeSvg(bwip: Bwip, code: string): string | null {
  if (!SAFE.test(code)) return null;
  return bwip.toSVG({ bcid: "qrcode", text: code, scale: 3 });
}

// One label, 50 x 25 mm unless another size is chosen, black on white: the QR code, and under it the part name in bold capitals.
export function BarcodeLabel({ code, name, size = "50x25" }: BarcodeLabelProps): ReactElement {
  const bwip = useBwip();
  const svg = useMemo(() => (bwip ? barcodeSvg(bwip, code) : null), [bwip, code]);
  const fit = BY_SIZE[size];
  return (
    <figure
      aria-label={`Label for ${name}`}
      className={`label m-0 box-border flex ${fit.paper} flex-col items-center justify-between overflow-hidden bg-(--bg-surface) px-[2mm] py-[1.5mm] text-(--text-primary)`}
    >
      {svg ? <div aria-hidden="true" className={`[&>svg]:block ${fit.qr}`} dangerouslySetInnerHTML={{ __html: svg }} /> : null}
      <figcaption className={`line-clamp-2 w-full text-center ${fit.name} leading-tight font-semibold uppercase`}>{name}</figcaption>
    </figure>
  );
}
