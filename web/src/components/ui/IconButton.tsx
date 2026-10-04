import type { ButtonHTMLAttributes, ReactElement } from "react";
import { Icon, type IconName } from "./Icon";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  label: string;
  icon: IconName;
}

export function IconButton({ label, icon, className = "", type = "button", ...rest }: IconButtonProps): ReactElement {
  return (
    <button
      type={type}
      {...rest}
      aria-label={label}
      className={`inline-grid size-(--control-md) cursor-pointer place-items-center rounded-(--radius-lg) border-0 bg-transparent text-(--text-primary) transition-[background-color,transform] duration-(--motion-fast) ease-(--ease-ui) hover:bg-(--bg-hover) active:scale-[0.98] active:bg-(--bg-pressed) ${className}`}
    >
      <Icon name={icon} />
    </button>
  );
}
