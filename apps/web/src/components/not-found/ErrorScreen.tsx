"use client";

import "@makola/ui/tokens/not-found.css";
import styles from "./not-found.module.css";

export interface ErrorBoundaryProps {
  readonly error: unknown;
  readonly reset: () => void;
  /** Re-fetches the page's data before rendering again (Next.js 16.2+). */
  readonly unstable_retry?: () => void;
}

/**
 * What a customer or staff member sees when a page fails (UI_UX §6.3): the same
 * frame as the 404 page, one action to try again and a link home. Nothing from the
 * error is shown; the reference lets support find the entry in the server log.
 */
export function ErrorScreen({
  error,
  reset,
  unstable_retry: retry,
  brand,
  homeLabel,
}: ErrorBoundaryProps & { readonly brand: string; readonly homeLabel: string }) {
  const digest =
    error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <main className={`theme-not-found ${styles.page}`}>
      <a className={styles.brand} href="/">
        <span className={styles.mark} aria-hidden="true">
          M
        </span>
        {brand}
      </a>

      <div className={styles.center} role="alert">
        <h1 className={styles.title}>Something went wrong.</h1>
        <p className={styles.body}>
          This page could not be shown. Nothing you entered was lost on our side; please try again in a moment.
        </p>
        <div className={styles.actions}>
          <button type="button" className={`${styles.primary} ${styles.retry}`} onClick={() => (retry ?? reset)()}>
            Try again
          </button>
          <a className={styles.secondary} href="/">
            {homeLabel}
          </a>
        </div>
      </div>

      <p className={styles.foot}>{digest ? `Error reference ${digest}` : "Error"}</p>
    </main>
  );
}
