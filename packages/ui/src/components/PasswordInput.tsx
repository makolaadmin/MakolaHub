"use client";

import { useEffect, useRef, useState } from "react";
import { Input, type InputProps } from "./Field";
import styles from "./PasswordInput.module.css";

/**
 * A password with an eye at its right that shows and hides what is typed (UI_UX §4.4).
 * It is hidden again as the form is sent, so a second try never starts on show.
 */
export function PasswordInput({ disabled, ...rest }: Omit<InputProps, "type" | "ref" | "leadingIcon" | "prefix">) {
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);

  return (
    <span className={styles.password}>
      <Input
        autoCapitalize="none"
        spellCheck={false}
        {...rest}
        ref={input}
        type={shown ? "text" : "password"}
        disabled={disabled}
      />
      <button
        type="button"
        className={styles.eye}
        aria-label={shown ? "Hide password" : "Show password"}
        disabled={disabled}
        // The field keeps the focus, so typing goes on.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setShown(!shown)}
      >
        <Eye open={shown} />
      </button>
    </span>
  );
}

/** Open while the password can be read; closed, its lid comes down and the lashes show. */
function Eye({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-open={open ? "" : undefined}>
      <path d="M2.5 12.5C7 19 17 19 21.5 12.5" />
      <path className={styles.lid} d="M2.5 12.5C7 6 17 6 21.5 12.5" />
      <path className={styles.brow} d="M5 6.6C9 3.4 15 3.4 19 6.6" />
      <circle className={styles.pupil} cx="12" cy="12.5" r="2.6" />
      <path className={styles.lashes} d="M12 17.4v3M6.9 16.2l-1.5 2.6M17.1 16.2l1.5 2.6" />
    </svg>
  );
}
