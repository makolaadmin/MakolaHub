"use client";

import { useActionState } from "react";
import { pairScreen, type PairState } from "@/lib/kds/actions";
import styles from "./kds.module.css";

export function PairForm() {
  const [state, action, pending] = useActionState<PairState, FormData>(pairScreen, {});
  return (
    <div className={`theme-pos ${styles.kds}`}>
      <div className={styles.cover}>
        <div className={styles.coverCard}>
          <h1>Pair this screen</h1>
          <p>Ask a manager for a pairing code in Admin → Devices. Codes work once, for 10 minutes.</p>
          <form action={action} className={styles.pairForm}>
            <label htmlFor="kds-code" className={styles.meta}>
              Pairing code
            </label>
            <input
              id="kds-code"
              name="code"
              className={styles.codeInput}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={9}
              placeholder="XXXX-XXXX"
              aria-describedby={state.error ? "kds-code-error" : undefined}
              required
            />
            {state.error ? (
              <p id="kds-code-error" className={styles.pairError} role="alert">
                {state.error}
              </p>
            ) : null}
            <button type="submit" className={styles.startButton} aria-disabled={pending || undefined}>
              {pending ? "Pairing…" : "Pair screen"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
