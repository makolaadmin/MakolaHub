"use client";

import { useActionState } from "react";
import { Button, Field, Input } from "@makola/ui";
import { changeStaffPassword, type StaffFormState } from "@/lib/auth/staff-actions";
import { HandoffSubmit } from "./HandoffSubmit";
import styles from "./staff.module.css";

/** The first-sign-in password change (ADR-073): the temporary password is replaced before anything else. */
export function ChangePasswordPanel({ next }: { next: string | null }) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(changeStaffPassword, {});
  if (state.handoff) return <HandoffSubmit {...state.handoff} />;
  return (
    <form action={action} className={styles.form} noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="New password" hint="At least 10 characters">
        <Input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      </Field>
      <Field label="New password again" error={state.error}>
        <Input name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      </Field>
      <Button type="submit" variant="action" size="lg" fullWidth pending={pending} pendingLabel="Saving">
        Save password
      </Button>
    </form>
  );
}
