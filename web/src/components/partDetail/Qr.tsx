import { useEffect, useState, type ReactElement } from "react";
import { fetchQr } from "../../lib/parts";
import { Skeleton } from "../ui/Skeleton";

// The code is an SVG behind the bearer token, so it is fetched and shown from a blob URL.
export function Qr({ sku }: { sku: string }): ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    fetchQr(sku)
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [sku]);
  if (!url) return <Skeleton className="size-40" />;
  return <img src={url} alt={`QR code for ${sku}`} className="size-40 rounded-(--radius-lg) border border-(--border-subtle) bg-(--bg-surface) p-2" />;
}
