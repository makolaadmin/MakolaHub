"use client";

import { useActionState } from "react";
import { Notice } from "@makola/ui";
import { openWorkspace, type StaffFormState } from "@/lib/auth/staff-actions";
import type { AppChoice } from "./AppSwitcher";
import { HandoffSubmit } from "./HandoffSubmit";
import styles from "./staff.module.css";

/**
 * "Choose an app" (ADR-050): the applications the caller may open, from the
 * database. Sign-in normally lands staff in one directly; this page is the
 * fallback. Choosing is navigation; the destination checks access again.
 */
export function AppChooser({
  apps,
  error,
}: {
  apps: readonly (AppChoice & { description: string })[];
  error: string | null;
}) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(openWorkspace, {});

  if (state.handoff) return <HandoffSubmit {...state.handoff} />;

  return (
    <form action={action} className={styles.form}>
      {state.error || error ? (
        <Notice tone="bad" live>
          {state.error ?? error}
        </Notice>
      ) : null}
      <ul className={styles.workspaces} aria-label="Your apps">
        {apps.map((choice) => (
          <li key={choice.app}>
            <button
              type="submit"
              name="workspace"
              value={choice.instanceId}
              className={styles.workspace}
              disabled={pending}
            >
              <span className={styles.workspaceName}>{choice.label}</span>
              <span className={styles.workspaceMeta}>{choice.description}</span>
            </button>
          </li>
        ))}
      </ul>
    </form>
  );
}
