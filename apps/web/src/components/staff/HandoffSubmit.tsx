"use client";

import { useEffect, useRef } from "react";
import { Spinner } from "@makola/ui";

/**
 * Carries a handoff secret to the other staff host in a POST body (SECURITY
 * §12.4): never in a URL or browser storage. Submits itself once mounted; the
 * button is there if scripts are slow or blocked.
 */
export function HandoffSubmit({ action, secret, label }: { action: string; secret: string; label: string }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.submit();
  }, []);

  return (
    <form ref={form} method="post" action={action} aria-live="polite">
      <input type="hidden" name="secret" value={secret} />
      <p style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
        <Spinner label={`Opening ${label}`} size={16} /> Opening {label}…
      </p>
      <noscript>
        <button type="submit">Continue to {label}</button>
      </noscript>
    </form>
  );
}
