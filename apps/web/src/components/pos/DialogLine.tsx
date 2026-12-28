import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import styles from "./small-dialog.module.css";

/** A field with its icon; its name is its placeholder, as on the Order side. */
export function DialogLine({
  ref,
  icon,
  label,
  error = null,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>;
  icon: ReactNode;
  label: string;
  error?: string | null;
}) {
  const id = useId();
  return (
    <div className={styles.line}>
      <span aria-hidden="true">{icon}</span>
      <input
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        {...input}
        ref={ref}
        aria-label={label}
        aria-invalid={error ? true : input["aria-invalid"]}
        aria-describedby={error ? id : undefined}
      />
      {error ? (
        <small id={id} role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}
