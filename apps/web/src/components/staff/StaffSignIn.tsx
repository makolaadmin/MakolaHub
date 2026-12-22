"use client";

import { useActionState } from "react";
import { Button, Field, Input, Notice } from "@makola/ui";
import { continueToLanding, signInStaff, type StaffFormState } from "@/lib/auth/staff-actions";
import { HandoffSubmit } from "./HandoffSubmit";
import styles from "./staff.module.css";

interface Props {
  appLabel: string;
  next: string | null;
  notice: string | null;
  /** Set when this browser already has a live staff session on this host. */
  signedInAs: string | null;
}

/** Username sign-in, shared by `admin.` and `pos.` (SECURITY §12.1). */
/**
 * The page re-renders after the action sets the session cookie, so this
 * component stays mounted in every state: the handoff that the action returns
 * must not be replaced by a redirect.
 */
export function StaffSignIn({ appLabel, next, notice, signedInAs }: Props) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(signInStaff, {});
  const [onward, continueAction, continuing] = useActionState<StaffFormState, FormData>(continueToLanding, {});

  return (
    <main className={styles.centered}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <p className={styles.eyebrow}>{appLabel}</p>
          <h1 className={styles.title}>Staff sign-in</h1>
          <p className={styles.lead}>One sign-in opens every Makola workspace you are assigned to.</p>
        </div>
        {state.handoff || onward.handoff ? (
          <HandoffSubmit {...(state.handoff ?? onward.handoff)!} />
        ) : signedInAs ? (
          <form action={continueAction} className={styles.form}>
            <p className={styles.lead}>
              You are signed in as <strong>{signedInAs}</strong>.
            </p>
            <input type="hidden" name="next" value={next ?? ""} />
            <Button type="submit" variant="primary" fullWidth pending={continuing} pendingLabel="Opening">
              Continue
            </Button>
          </form>
        ) : (
          <form action={action} className={styles.form} noValidate>
            {state.error ? (
              <Notice tone="bad" live>
                {state.error}
              </Notice>
            ) : notice ? (
              <Notice tone="info">{notice}</Notice>
            ) : null}
            <input type="hidden" name="next" value={next ?? ""} />
            <Field label="Username" required>
              <Input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
            </Field>
            <Field label="Password" required>
              <Input name="password" type="password" autoComplete="current-password" required />
            </Field>
            <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Signing in">
              Sign in
            </Button>
          </form>
        )}
        <p className={styles.footer}>Forgot your password? Ask the admin to reset it.</p>
      </div>
    </main>
  );
}
