import { useEffect, useState } from "react";
import { fetchAvatar } from "../lib/avatarCrop";

/** A blob address for the signed-in person's photo, or null. `version` changes when the photo does. */
export function useAvatarUrl(has: boolean, version: number): string | null {
  const [state, setState] = useState<{ url: string; key: string } | null>(null);
  const key = `${has}|${version}`;
  useEffect(() => {
    if (!has) return;
    let alive = true;
    let made: string | null = null;
    fetchAvatar().then(
      (blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setState({ url: made, key });
      },
      () => undefined,
    );
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [has, key]);
  return has && state?.key === key ? state.url : null;
}
