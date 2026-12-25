"use client";

import { useActionState } from "react";
import { Button, Field, Input, PasswordInput } from "@makola/ui";
import { continueToLanding, signInStaff, type StaffFormState } from "@/lib/auth/staff-actions";
import { HandoffSubmit } from "./HandoffSubmit";
import { StaffCard } from "./StaffCard";
import styles from "./staff.module.css";

interface Props {
  appLabel: string;
  next: string | null;
  notice: string | null;
  /** Set when this browser already has a live staff session on this host. */
  signedInAs: string | null;
}

/**
 * Username sign-in, shared by `admin.` and `pos.` (SECURITY §12.1).
 * The page re-renders after the action sets the session cookie, so this
 * component stays mounted in every state: the handoff that the action returns
 * must not be replaced by a redirect.
 */
export function StaffSignIn({ appLabel, next, notice, signedInAs }: Props) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(signInStaff, {});
  const [onward, continueAction, continuing] = useActionState<StaffFormState, FormData>(continueToLanding, {});
  const handoff = state.handoff ?? onward.handoff;

  return (
    <main className={styles.centered}>
      <StaffCard
        appLabel={appLabel}
        title="Staff sign-in"
        lead={handoff ? null : (signedInAs ?? notice)}
        foot={signedInAs || handoff ? null : "Forgot password? Ask a manager."}
      >
        {handoff ? (
          <HandoffSubmit {...handoff} />
        ) : signedInAs ? (
          <form action={continueAction} className={styles.form}>
            <input type="hidden" name="next" value={next ?? ""} />
            <Button type="submit" variant="action" size="lg" fullWidth pending={continuing} pendingLabel="Opening">
              Continue
            </Button>
          </form>
        ) : (
          <form action={action} className={styles.form} noValidate>
            <input type="hidden" name="next" value={next ?? ""} />
            <Field label="Username">
              <Input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                defaultValue={state.username}
                required
              />
            </Field>
            <Field label="Password" error={state.error}>
              <PasswordInput name="password" autoComplete="current-password" required />
            </Field>
            <Button type="submit" variant="action" size="lg" fullWidth pending={pending} pendingLabel="Signing in">
              Sign in
            </Button>
          </form>
        )}
      </StaffCard>
    </main>
  );
}
