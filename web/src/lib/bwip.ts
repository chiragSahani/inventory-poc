import { useEffect, useState } from "react";

export type Bwip = typeof import("bwip-js").default;

// The barcode library is large, so it is fetched the first time a barcode is drawn and kept after that.
let loaded: Bwip | null = null;

export async function loadBwip(): Promise<Bwip> {
  loaded ??= (await import("bwip-js")).default;
  return loaded;
}

/** The library once it has arrived, `null` until then. Already-loaded means the first render has it. */
export function useBwip(): Bwip | null {
  const [lib, setLib] = useState<Bwip | null>(loaded);
  useEffect(() => {
    if (lib) return;
    let stale = false;
    void loadBwip().then((b) => {
      if (!stale) setLib(b);
    });
    return () => {
      stale = true;
    };
  }, [lib]);
  return lib;
}
