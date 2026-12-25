import { useId, type ReactNode, type TableHTMLAttributes } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { formatCents, toCents } from "@makola/domain";
import { cx } from "../lib/cx";
import styles from "./Display.module.css";

export type BadgeTone = "neutral" | "good" | "warn" | "bad" | "info" | "accent";

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

/** A status pill or tag. Status is always written out, never colour alone (UI_UX §7). */
export function Badge({ tone = "neutral", children, className }: BadgeProps) {
  return <span className={cx(styles.badge, styles[tone], className)}>{children}</span>;
}

/** Alias used by the POS specification ("status tags"). */
export const Tag = Badge;

export interface PanelProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** No padding, for tables. */
  flush?: boolean;
  headingLevel?: 2 | 3;
  children: ReactNode;
  className?: string;
}

export function Panel({
  title,
  description,
  actions,
  flush = false,
  headingLevel = 2,
  children,
  className,
}: PanelProps) {
  const id = useId();
  const Heading = `h${headingLevel}` as const;
  return (
    <section aria-labelledby={title ? id : undefined} className={cx(styles.panel, flush && styles.flush, className)}>
      {title ? (
        <div className={styles.panelHead}>
          <div>
            <Heading id={id} className={styles.panelTitle}>
              {title}
            </Heading>
            {description ? <p className={styles.panelDescription}>{description}</p> : null}
          </div>
          {actions ? <div className={styles.panelActions}>{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Every table has a caption; hide it visually when the panel title already says it. */
  caption: ReactNode;
  captionHidden?: boolean;
}

/** A styled native table. Use <th scope="col"> headers; numbers are tabular. */
export function Table({ caption, captionHidden = false, className, children, ...rest }: TableProps) {
  return (
    <div className={styles.tableWrap}>
      <table {...rest} className={cx(styles.table, className)}>
        <caption className={captionHidden ? "sr-only" : styles.caption}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export interface MoneyProps {
  /** Integer cents from the server (ADR-005: prices are never computed in the browser). */
  cents: number;
  currency?: string;
  /** A struck-through regular price, read as "regular price" by screen readers. */
  struck?: boolean;
  /** Prefix "from" for items with several prices. */
  from?: boolean;
  className?: string;
}

export function Money({ cents, currency = "USD", struck = false, from = false, className }: MoneyProps) {
  const text = formatCents(toCents(cents), currency);
  if (struck) {
    return (
      <s className={cx(styles.money, styles.struck, className)}>
        <span className="sr-only">Regular price </span>
        {text}
      </s>
    );
  }
  return (
    <span className={cx(styles.money, className)}>
      {from ? <span className={styles.from}>from </span> : null}
      {text}
    </span>
  );
}

export interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Names the group, e.g. "Quantity of Jollof Rice". */
  label?: string;
  size?: "sm" | "md" | "lg";
  /** At the smallest quantity the − becomes a bin that takes the item out. */
  onRemove?: () => void;
  /** Names the bin, e.g. "Remove Jollof Rice". */
  removeLabel?: string;
  className?: string;
}

/** − n + with labelled buttons; the count is announced when it changes. */
export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 99,
  label = "Quantity",
  size = "sm",
  onRemove,
  removeLabel = "Remove",
  className,
}: QuantityStepperProps) {
  const removes = onRemove !== undefined && value <= min;
  return (
    <div
      role="group"
      aria-label={label}
      className={cx(styles.stepper, size === "md" && styles.stepperMd, size === "lg" && styles.stepperLg, className)}
    >
      <button
        type="button"
        className={styles.stepButton}
        aria-label={removes ? removeLabel : "Decrease"}
        disabled={value <= min && !removes}
        onClick={() => (removes ? onRemove() : onChange(Math.max(min, value - 1)))}
      >
        {removes ? <Trash2 aria-hidden="true" /> : <Minus aria-hidden="true" />}
      </button>
      <output aria-live="polite" className={styles.count}>
        {value}
      </output>
      <button
        type="button"
        className={styles.stepButton}
        aria-label="Increase"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}
