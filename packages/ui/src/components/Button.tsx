import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "../lib/cx";
import styles from "./Button.module.css";

export type ButtonVariant = "default" | "primary" | "action" | "danger" | "danger-solid" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `action` is the one red forward action per view (UI_UX §1, §3.6). */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Disables the button and, with `pendingLabel`, replaces the label ("Saving…"). */
  pending?: boolean;
  pendingLabel?: string;
  icon?: ReactNode;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const variantClass: Record<ButtonVariant, string | undefined> = {
  default: undefined,
  primary: styles.primary,
  action: styles.action,
  danger: styles.danger,
  "danger-solid": styles.dangerSolid,
  ghost: styles.ghost,
};

export function Button({
  variant = "default",
  size = "md",
  pending = false,
  pendingLabel,
  icon,
  fullWidth = false,
  disabled,
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cx(
        styles.button,
        variantClass[variant],
        size !== "md" && styles[size],
        fullWidth && styles.full,
        className,
      )}
    >
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Required: the accessible name of an icon-only button (UI_UX §7). */
  label: string;
  icon: ReactNode;
  variant?: "ghost" | "default" | "danger";
  size?: "sm" | "md";
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  icon,
  variant = "ghost",
  size = "md",
  type = "button",
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={rest.title ?? label}
      className={cx(
        styles.button,
        styles.iconButton,
        variant === "ghost" && styles.ghost,
        variant === "danger" && styles.danger,
        size === "sm" && styles.iconSm,
        className,
      )}
    >
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
    </button>
  );
}
