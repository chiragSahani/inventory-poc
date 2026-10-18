import { useMemo, type ReactElement } from "react";
import { useBwip, type Bwip } from "../../lib/bwip";
import { CODE_RE } from "../../lib/partEditor";
import { FormCard } from "./FormCard";
import { Text } from "./Cards";
import type { FormApi } from "./form";

// Only a code the server would accept is drawn, so odd text never ends up in markup.
export function code128Svg(bwip: Bwip, code: string): string | null {
  if (!CODE_RE.test(code)) return null;
  return bwip.toSVG({ bcid: "code128", text: code, scale: 2, height: 12, includetext: true, textxalign: "center" });
}

interface Props {
  form: FormApi;
  mode: "add" | "edit";
  code: string;
  printAfter: boolean;
  onPrintAfter: (on: boolean) => void;
}

export function BarcodeCard({ form, mode, code, printAfter, onPrintAfter }: Props): ReactElement {
  const bwip = useBwip();
  const svg = useMemo(() => (bwip ? code128Svg(bwip, code) : null), [bwip, code]);
  const loading = bwip === null && CODE_RE.test(code);
  return (
    <FormCard title="Barcode">
      <Text
        form={form}
        name="code"
        label="Part code"
        mono
        readOnly={mode === "edit"}
        hint={mode === "add" ? "Made for you. Change it only if the part already has a code." : "The code can't be changed once the part exists."}
      />
      <div role="img" aria-label={svg ? `Barcode for ${code}` : "No barcode yet"} className="grid min-h-24 place-items-center rounded-(--radius-md) bg-(--bg-sunken) p-3">
        {svg ? (
          <div aria-hidden="true" className="[&>svg]:mx-auto [&>svg]:block [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-72" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <span className="t-caption text-(--text-secondary)">{loading ? "Getting the barcode ready." : "The barcode shows once the code is valid."}</span>
        )}
      </div>
      {mode === "add" ? (
        <label className="flex min-h-(--control-md) cursor-pointer items-center gap-3 t-body">
          <input type="checkbox" checked={printAfter} onChange={(e) => onPrintAfter(e.target.checked)} className="size-5 cursor-pointer accent-(--action-primary)" />
          Print label after saving
        </label>
      ) : null}
    </FormCard>
  );
}
