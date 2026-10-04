import { useMemo, type ReactElement } from "react";
import bwipjs from "bwip-js";

interface BarcodeLabelProps {
  code: string;
  name: string;
}

// The barcode is drawn from the part code, which only has letters, numbers, dot, dash and underscore.
// Anything else gets no barcode rather than markup built from odd text.
const SAFE = /^[A-Za-z0-9._-]{1,64}$/;

export function barcodeSvg(code: string): string | null {
  if (!SAFE.test(code)) return null;
  return bwipjs.toSVG({ bcid: "qrcode", text: code, scale: 3 });
}

// One 50 x 25 mm label, black on white: the QR code, and under it the part name in bold capitals.
export function BarcodeLabel({ code, name }: BarcodeLabelProps): ReactElement {
  const svg = useMemo(() => barcodeSvg(code), [code]);
  return (
    <figure
      aria-label={`Label for ${name}`}
      className="label m-0 box-border flex h-[25mm] w-[50mm] flex-col items-center justify-between overflow-hidden bg-(--bg-surface) px-[2mm] py-[1.5mm] text-(--text-primary)"
    >
      {svg ? <div aria-hidden="true" className="[&>svg]:block [&>svg]:size-[16mm]" dangerouslySetInnerHTML={{ __html: svg }} /> : null}
      <figcaption className="line-clamp-2 w-full text-center text-[8pt] leading-tight font-bold uppercase">{name}</figcaption>
    </figure>
  );
}
