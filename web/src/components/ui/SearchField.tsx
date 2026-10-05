import type { Ref, ReactElement } from "react";
import { FIELD_FOCUS } from "./fieldStyles";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

interface SearchFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputRef?: Ref<HTMLInputElement>;
}

export function SearchField({ label, value, onChange, placeholder, inputRef }: SearchFieldProps): ReactElement {
  return (
    <div role="search" className="relative min-w-0 flex-1 basis-64">
      <Icon name="search" size={20} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--text-secondary)" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        className={`block min-h-(--control-md) w-full rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) ${FIELD_FOCUS} pr-11 pl-10 t-body text-(--text-primary) placeholder:text-(--text-secondary) [&::-webkit-search-cancel-button]:hidden`}
      />
      {value ? (
        <IconButton label="Clear search" icon="close" onClick={() => onChange("")} className="absolute top-0 right-0" />
      ) : null}
    </div>
  );
}
