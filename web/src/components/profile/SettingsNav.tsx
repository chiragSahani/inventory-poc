import type { ReactElement } from "react";
import type { IconName } from "../ui/Icon";
import { Icon } from "../ui/Icon";
import { SegmentedControl } from "../ui/SegmentedControl";

export interface NavSection {
  id: string;
  label: string;
  icon: IconName;
}

interface SettingsNavProps {
  sections: NavSection[];
  active: string;
  onGo: (id: string) => void;
  /** Wide screens get the sticky list; phones get a row that scrolls sideways. */
  wide: boolean;
}

export function SettingsNav({ sections, active, onGo, wide }: SettingsNavProps): ReactElement {
  if (!wide) {
    return (
      <nav aria-label="Settings sections" className="min-w-0">
        <SegmentedControl label="Jump to a section" scroll value={active} onChange={onGo} options={sections.map((s) => ({ value: s.id, label: s.label }))} />
      </nav>
    );
  }
  return (
    <nav aria-label="Settings sections" className="sticky top-6 self-start">
      <ul className="m-0 grid list-none gap-1 p-0">
        {sections.map((s) => {
          const current = s.id === active;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={current ? "location" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  onGo(s.id);
                }}
                className={`flex min-h-(--control-sm) items-center gap-3 rounded-(--radius-lg) px-3 t-callout no-underline hover:bg-(--bg-hover) ${current ? "bg-(--bg-selected) font-semibold text-(--text-primary)" : "text-(--text-secondary)"}`}
              >
                <Icon name={s.icon} size={18} filled={current} />
                {s.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
