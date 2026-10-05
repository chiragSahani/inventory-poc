import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect: () => void;
  danger?: boolean;
}

interface ActionMenuProps {
  /** Names the button, e.g. "More actions for Ball bearing 6205". */
  label: string;
  items: MenuItem[];
  /** A labelled button instead of the three dots, e.g. "+ New". */
  button?: { text: string; icon: IconName };
  /** The round icon button's picture, when it is not the three dots. */
  icon?: IconName;
  /** Extra classes for the round icon button, e.g. a dark filled camera. */
  iconClassName?: string;
}

interface Spot {
  top: number;
  right: number;
}

// A menu button: Enter, Space or the arrow keys open it, the arrows move, Escape closes and returns focus.
// The list is drawn on the page itself, so a table that scrolls sideways does not clip it.
export function ActionMenu({ label, items, button, icon = "more", iconClassName = "size-(--control-sm)" }: ActionMenuProps): ReactElement {
  const id = useId();
  const [spot, setSpot] = useState<Spot | null>(null);
  const trigger = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const close = (refocus: boolean): void => {
    setSpot(null);
    if (refocus) trigger.current?.querySelector("button")?.focus();
  };
  const open = (): void => {
    const box = trigger.current?.getBoundingClientRect();
    if (box) setSpot({ top: box.bottom + 4, right: window.innerWidth - box.right });
  };
  const focusItem = (index: number): void => {
    const nodes = list.current?.querySelectorAll<HTMLElement>("[role='menuitem']");
    if (nodes?.length) nodes[(index + nodes.length) % nodes.length].focus();
  };

  const isOpen = spot !== null;
  useEffect(() => {
    if (!isOpen) return;
    list.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
    const away = (e: Event): void => {
      if (e.target instanceof Node && !list.current?.contains(e.target) && !trigger.current?.contains(e.target)) setSpot(null);
    };
    const leave = (): void => setSpot(null);
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", leave, { capture: true });
    window.addEventListener("resize", leave);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("scroll", leave, { capture: true });
      window.removeEventListener("resize", leave);
    };
  }, [isOpen]);

  const move = (e: React.KeyboardEvent<HTMLUListElement>): void => {
    const nodes = [...(list.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") focusItem(at + 1);
    else if (e.key === "ArrowUp") focusItem(at - 1);
    else if (e.key === "Home") focusItem(0);
    else if (e.key === "End") focusItem(-1);
    else if (e.key === "Escape") close(true);
    else if (e.key === "Tab") close(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  };

  return (
    <span ref={trigger} className="inline-block">
      {button ? (
        <Button
          variant="dark"
          icon={button.icon}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={spot !== null}
          aria-controls={spot ? id : undefined}
          onClick={() => (spot ? close(false) : open())}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !spot) {
              e.preventDefault();
              open();
            }
          }}
        >
          {button.text}
        </Button>
      ) : (
        <IconButton
          label={label}
          icon={icon}
          aria-haspopup="menu"
          aria-expanded={spot !== null}
          aria-controls={spot ? id : undefined}
          onClick={() => (spot ? close(false) : open())}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !spot) {
              e.preventDefault();
              open();
            }
          }}
          className={iconClassName}
        />
      )}
      {spot
        ? createPortal(
            <ul
              ref={list}
              id={id}
              role="menu"
              aria-label={label}
              onKeyDown={move}
              style={{ top: spot.top, right: spot.right }}
              className="fixed z-50 m-0 min-w-48 list-none rounded-(--radius-lg) border border-(--border-subtle) bg-(--bg-surface) p-1 shadow-e2"
            >
              {items.map((item) => (
                <li key={item.label} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      close(false);
                      item.onSelect();
                    }}
                    className={`flex min-h-(--control-md) w-full cursor-pointer items-center gap-3 rounded-(--radius-md) border-0 bg-transparent px-3 text-left font-[inherit] t-callout hover:bg-(--bg-hover) focus-visible:bg-(--bg-hover) ${item.danger ? "text-(--danger-fg)" : "text-(--text-primary)"}`}
                  >
                    <Icon name={item.icon} size={18} />
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </span>
  );
}
