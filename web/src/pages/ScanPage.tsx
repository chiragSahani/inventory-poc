import type { ReactElement } from "react";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useScan } from "../hooks/useScan";
import { ScanDesktop } from "../components/scan/ScanDesktop";
import { ScanMobile } from "../components/scan/ScanMobile";

export function ScanPage(): ReactElement {
  const scan = useScan();
  const desktop = useMediaQuery("(min-width: 900px)");
  if (!scan.signedIn) return <></>;
  return desktop ? <ScanDesktop scan={scan} /> : <ScanMobile scan={scan} />;
}
