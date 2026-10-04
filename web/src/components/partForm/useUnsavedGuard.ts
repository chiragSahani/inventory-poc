import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Warns before leaving a form with changes: on closing the tab, and on any in-app link, the sidebar included.
 * (BrowserRouter has no blocker, so links are caught in the capture phase before the router sees them.)
 */
export function useUnsavedGuard(dirty: boolean): { target: string | null; leave: () => void; stay: () => void } {
  const navigate = useNavigate();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent): void => e.preventDefault();
    const onClick = (e: MouseEvent): void => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      if (!link || !href.startsWith("/") || link.getAttribute("target") === "_blank") return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      setTarget(href);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return { target, leave: () => target && void navigate(target), stay: () => setTarget(null) };
}
