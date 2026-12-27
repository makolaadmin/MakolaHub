"use client";

import { useEffect } from "react";
import "@makola/ui/tokens/not-found.css";
import { sentryOptions } from "@/lib/observability/sentry-options";
import { LogoMark } from "@/components/brand/LogoMark";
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
 * error is shown.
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
  // A failure in the browser has no digest: the server never saw it, so it is reported from here,
  // once, when Sentry is on (MAK-024). A digest means the server already reported it.
  useEffect(() => {
    if (digest || !sentryOptions().enabled) return;
    void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error)).catch(() => undefined);
  }, [digest, error]);
  return (
    <main className={`theme-not-found ${styles.page}`}>
      <a className={styles.brand} href="/">
        <LogoMark className={styles.mark} />
        {brand}
      </a>

      <div className={styles.center} role="alert">
        <h1 className={`${styles.title} ${styles.plain}`}>Something went wrong</h1>
        <div className={styles.actions}>
          <button type="button" className={`${styles.primary} ${styles.retry}`} onClick={() => (retry ?? reset)()}>
            Try again
          </button>
          <a className={styles.secondary} href="/">
            {homeLabel}
          </a>
        </div>
      </div>
    </main>
  );
}
