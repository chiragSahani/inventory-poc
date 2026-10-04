import type { ReactElement, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

interface EmptyStateProps {
  icon: IconName;
  title: string;
  text: string;
  primary?: ReactNode;
  secondary?: ReactNode;
}

export function EmptyState({ icon, title, text, primary, secondary }: EmptyStateProps): ReactElement {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-(--well-lg) place-items-center rounded-(--radius-xl) bg-(--bg-selected) text-(--text-brand)">
        <Icon name={icon} />
      </span>
      <h2 className="m-0 mt-5 t-empty text-(--text-primary)">{title}</h2>
      <p className="m-0 mt-2 max-w-md t-body text-(--text-secondary)">{text}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {primary}
        {secondary}
      </div>
    </div>
  );
}
