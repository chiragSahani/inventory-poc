import { useId, useState, type KeyboardEvent, type ReactElement } from "react";
import { Icon } from "../ui/Icon";

interface ChipInputProps {
  label: string;
  hint?: string;
  value: string[];
  onChange: (value: string[]) => void;
  max?: number;
}

// Type a name and press Enter or comma to add it; each chip has a button to remove it.
export function ChipInput({ label, hint, value, onChange, max = 30 }: ChipInputProps): ReactElement {
  const id = useId();
  const [text, setText] = useState("");
  const add = (): void => {
    const next = text.trim().slice(0, 200);
    setText("");
    if (next && !value.some((v) => v.toLowerCase() === next.toLowerCase()) && value.length < max) onChange([...value, next]);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add();
    } else if (e.key === "Backspace" && text === "" && value.length > 0) onChange(value.slice(0, -1));
  };
  return (
    <div>
      <label htmlFor={id} className="block t-small-medium text-(--text-secondary)">
        {label}
      </label>
      <div className="mt-1 flex min-h-(--control-md) flex-wrap items-center gap-2 rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) px-2 py-1.5">
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full bg-(--bg-muted) py-0.5 pr-1 pl-3 t-body">
            {v}
            <button
              type="button"
              aria-label={`Remove ${v}`}
              onClick={() => onChange(value.filter((x) => x !== v))}
              className="inline-grid size-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-(--text-secondary) hover:bg-(--bg-hover)"
            >
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          onBlur={add}
          aria-describedby={`${id}-note`}
          autoComplete="off"
          className="min-h-8 min-w-32 flex-1 border-0 bg-transparent px-1 font-[inherit] t-body text-(--text-primary) outline-offset-4"
        />
      </div>
      <p id={`${id}-note`} className="m-0 mt-1 t-caption text-(--text-secondary)">
        {hint ?? "Press Enter after each one."}
      </p>
    </div>
  );
}
