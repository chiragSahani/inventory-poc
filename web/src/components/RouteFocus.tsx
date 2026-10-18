import { useEffect, useRef, useState, type ReactElement } from "react";
import { isTypingTarget } from "../lib/scanner";

const SITE = "Accretion Industries";

// On every route change: put focus on the page's h1 (so a ring left on the link that was used goes
// away and screen-reader users start at the top of the new page), set the tab title, and announce the
// page politely. A page that already focused a text field itself, like Scan, keeps that focus.
export function RouteFocus({ pathname }: { pathname: string }): ReactElement {
  // The path last handled. Comparing paths (not "is this the first run") keeps StrictMode's second
  // effect run on first load from stealing focus.
  const handled = useRef(pathname);
  const [title, setTitle] = useState("");

  useEffect(() => {
    if (handled.current === pathname) return;
    handled.current = pathname;
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>("main h1");
      const name = heading?.textContent?.trim() ?? "";
      document.title = name ? `${name} · ${SITE}` : SITE;
      setTitle(name);
      if (isTypingTarget(document.activeElement)) return;
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
      } else {
        document.getElementById("main")?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <div aria-live="polite" className="sr-only">
      {title}
    </div>
  );
}

/** Rendered next to the page inside Suspense, so it mounts only once the page itself has. */
export function PageReady({ pathname, onReady }: { pathname: string; onReady: (pathname: string) => void }): null {
  useEffect(() => onReady(pathname), [pathname, onReady]);
  return null;
}
