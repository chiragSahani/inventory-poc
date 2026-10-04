import { useCallback, useEffect, useState } from "react";
import { isTypingTarget } from "../lib/scanner";
import { useMediaQuery } from "./useMediaQuery";

const KEY = "sidebar:collapsed";

function read(): boolean | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === null ? null : value === "1";
  } catch {
    return null;
  }
}

function write(collapsed: boolean): void {
  try {
    localStorage.setItem(KEY, collapsed ? "1" : "0");
  } catch {
    // Private mode or blocked storage: the sidebar still works, it just forgets.
  }
}

export interface SidebarState {
  collapsed: boolean;
  toggle: () => void;
  /** Spoken after a toggle, empty until then. */
  announcement: string;
}

// From 1200px the saved choice rules (expanded by default). Below that, 900 to 1199px, the rail starts
// collapsed and a choice only lasts until the page is reloaded. "[" and Ctrl/Cmd+B toggle it.
export function useSidebar(): SidebarState {
  const wide = useMediaQuery("(min-width: 1200px)");
  const [saved, setSaved] = useState(read);
  const [session, setSession] = useState<boolean | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const collapsed = wide ? (saved ?? false) : (session ?? true);

  useEffect(() => {
    document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  }, [collapsed]);

  const toggle = useCallback((): void => {
    const next = !collapsed;
    if (wide) {
      write(next);
      setSaved(next);
    } else setSession(next);
    setAnnouncement(next ? "Sidebar collapsed" : "Sidebar expanded");
  }, [collapsed, wide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.altKey) return;
      const bracket = e.key === "[" && !e.ctrlKey && !e.metaKey && !isTypingTarget(e.target);
      const chord = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b";
      if (!bracket && !chord) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return { collapsed, toggle, announcement };
}
