"use client";

import { useActionState } from "react";
import { Button, Field, Input, Notice } from "@makola/ui";
import { changeStaffPassword, type StaffFormState } from "@/lib/auth/staff-actions";
import { HandoffSubmit } from "./HandoffSubmit";
import styles from "./staff.module.css";

/** The first-sign-in password change (ADR-073): the temporary password is replaced before anything else. */
export function ChangePasswordPanel({ next }: { next: string | null }) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(changeStaffPassword, {});
  if (state.handoff) return <HandoffSubmit {...state.handoff} />;
  return (
    <form action={action} className={styles.form} noValidate>
      {state.error ? (
        <Notice tone="bad" live>
          {state.error}
        </Notice>
      ) : null}
      <p className={styles.lead}>
        You signed in with a temporary password. Choose your own: at least 10 characters, which only you know.
      </p>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="New password" required>
        <Input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      </Field>
      <Field label="New password again" required>
        <Input name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      </Field>
      <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Saving">
        Save password
      </Button>
    </form>
  );
}
