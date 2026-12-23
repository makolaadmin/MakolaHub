"use client";

import { type CSSProperties, useId, useRef, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "../lib/cx";
import styles from "./Choice.module.css";

export interface OptionGroupProps {
  legend: ReactNode;
  /** Status note beside the legend, e.g. "Required · Choose 1". */
  note?: ReactNode;
  noteTone?: "neutral" | "good" | "bad";
  children: ReactNode;
  className?: string;
}

/** A fieldset of option tiles: the legend names the group for screen readers. */
export function OptionGroup({ legend, note, noteTone = "neutral", children, className }: OptionGroupProps) {
  return (
    <fieldset className={cx(styles.group, className)}>
      <legend className={styles.legend}>
        <span>{legend}</span>
        {note ? <span className={cx(styles.note, styles[`note-${noteTone}`])}>{note}</span> : null}
      </legend>
      <div className={styles.tiles}>{children}</div>
    </fieldset>
  );
}

export interface OptionTileProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  type: "radio" | "checkbox";
  label: ReactNode;
  description?: ReactNode;
  /** Right-aligned text such as "+$1.50" or "Included". */
  aside?: ReactNode;
}

/** A checkbox or radio drawn as a tile. The native input keeps keyboard and screen-reader behaviour. */
export function OptionTile({ type, label, description, aside, className, ...rest }: OptionTileProps) {
  return (
    <label className={cx(styles.tile, className)}>
      <input {...rest} type={type} className={styles.native} />
      <span className={cx(styles.box, type === "radio" && styles.round)} aria-hidden="true">
        <Check />
      </span>
      <span className={styles.text}>
        <span className={styles.tileLabel}>{label}</span>
        {description ? <span className={styles.description}>{description}</span> : null}
      </span>
      {aside ? <span className={styles.aside}>{aside}</span> : null}
    </label>
  );
}

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role"> {
  label: ReactNode;
  hint?: ReactNode;
}

/** A labelled on/off switch: a checkbox with role="switch" (UI_UX §4.4). */
export function Switch({ label, hint, className, ...rest }: SwitchProps) {
  const id = useId();
  return (
    <label className={cx(styles.switchRow, className)}>
      <span className={styles.text}>
        <span className={styles.switchLabel}>{label}</span>
        {hint ? (
          <span id={`${id}-hint`} className={styles.description}>
            {hint}
          </span>
        ) : null}
      </span>
      <input
        {...rest}
        type="checkbox"
        role="switch"
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={styles.switch}
      />
    </label>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  /** Accessible name of the group. */
  label: string;
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * A single-choice segmented control: role="radiogroup" with roving focus.
 * Arrow keys, Home and End move the selection, as for native radios.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const current = options.findIndex((o) => o.value === value);
    const last = options.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = current >= last ? 0 : current + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = current <= 0 ? last : current - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  }

  // For the till's sliding thumb (Choice.module.css): how many choices, and which is chosen.
  const place = { "--n": options.length, "--i": options.findIndex((o) => o.value === value) } as CSSProperties;

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(styles.segmented, className)}
      style={place}
      onKeyDown={move}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={styles.segment}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? (
              <span className={styles.segmentIcon} aria-hidden="true">
                {option.icon}
              </span>
            ) : null}
            {typeof option.label === "string" ? (
              <span className={styles.segmentLabel} data-label={option.label}>
                {option.label}
              </span>
            ) : (
              option.label
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface ChipProps {
  children: ReactNode;
  /** A toggle chip when set (aria-pressed); a plain button chip otherwise. */
  pressed?: boolean;
  onClick?: () => void;
  count?: number;
  icon?: ReactNode;
  className?: string;
}

export function Chip({ children, pressed, onClick, count, icon, className }: ChipProps) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={cx(styles.chip, className)}>
      {icon ? (
        <span className={styles.segmentIcon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
      {count !== undefined ? <span className={styles.count}>{count}</span> : null}
    </button>
  );
}
