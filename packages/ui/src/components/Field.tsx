"use client";

import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronDown } from "lucide-react";
import { cx } from "../lib/cx";
import styles from "./Field.module.css";

interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export interface FieldProps {
  /** Every field has a visible label (UI_UX §4.4). */
  label: ReactNode;
  hint?: ReactNode;
  /** Shown below the control and linked with aria-describedby; sets aria-invalid. */
  error?: ReactNode;
  required?: boolean;
  /** Marks an optional field in the label ("optional"). */
  optional?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Label, hint and error for one control. The control (Input, Textarea, Select)
 * picks up its id, description and state from the field.
 */
export function Field({ label, hint, error, required = false, optional = false, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required ? (
          <span className={styles.required} aria-hidden="true">
            {" *"}
          </span>
        ) : null}
        {optional ? <span className={styles.optional}> optional</span> : null}
      </label>
      <FieldContext value={{ id, describedBy, invalid: Boolean(error), required }}>{children}</FieldContext>
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function useFieldControl(props: { id?: string; "aria-describedby"?: string; "aria-invalid"?: unknown }) {
  const field = useContext(FieldContext);
  return {
    id: props.id ?? field?.id,
    "aria-describedby": [field?.describedBy, props["aria-describedby"]].filter(Boolean).join(" ") || undefined,
    "aria-invalid": field?.invalid ? true : (props["aria-invalid"] as boolean | undefined),
    "aria-required": field?.required || undefined,
  };
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "prefix"> {
  /** A decorative leading icon (POS fields). */
  leadingIcon?: ReactNode;
  /** A short leading text such as "$" (money inputs). */
  prefix?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Input({ leadingIcon, prefix, className, ...rest }: InputProps) {
  const control = useFieldControl(rest);
  return (
    <span
      className={cx(styles.control, leadingIcon ? styles.withLead : prefix ? styles.withPrefix : undefined, className)}
    >
      {leadingIcon ? (
        <span className={styles.lead} aria-hidden="true">
          {leadingIcon}
        </span>
      ) : prefix ? (
        <span className={styles.lead} aria-hidden="true">
          {prefix}
        </span>
      ) : null}
      <input {...rest} {...control} className={styles.input} />
    </span>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ className, maxLength, value, ...rest }: TextareaProps) {
  const control = useFieldControl(rest);
  const length = typeof value === "string" ? value.length : undefined;
  return (
    <span className={cx(styles.control, className)}>
      <textarea {...rest} {...control} value={value} maxLength={maxLength} className={styles.textarea} />
      {maxLength && length !== undefined ? (
        <span className={styles.counter} aria-hidden="true">
          {length}/{maxLength}
        </span>
      ) : null}
    </span>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>;
}

export function Select({ className, children, ...rest }: SelectProps) {
  const control = useFieldControl(rest);
  return (
    <span className={cx(styles.control, className)}>
      <select {...rest} {...control} className={styles.select}>
        {children}
      </select>
      <ChevronDown className={styles.chevron} aria-hidden="true" />
    </span>
  );
}
