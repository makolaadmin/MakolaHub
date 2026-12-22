"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { Button, Field, Input, Notice } from "@makola/ui";
import { unlockRegister, type UnlockState } from "@/lib/pos/actions";
import { signOutStaff } from "@/lib/auth/staff-actions";
import staff from "@/components/staff/staff.module.css";
import styles from "./register.module.css";

/**
 * The idle lock (FR-P-16, ADR-013): after 10 idle minutes the register asks for
 * the cashier's password again. The cart stays as it was underneath. The lock is
 * enforced by the database, not only by this screen.
 */
export function PosLock({ name, username, onUnlocked }: { name: string; username: string; onUnlocked: () => void }) {
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlockRegister, {});
  useEffect(() => {
    if (state.unlocked) onUnlocked();
  }, [state, onUnlocked]);
  return (
    <div className={styles.lockOverlay} role="dialog" aria-modal="true" aria-labelledby="pos-lock-title">
      <div className={staff.card}>
        <div className={staff.brand}>
          <p className={staff.eyebrow}>
            <Lock aria-hidden="true" size={14} /> Register locked
          </p>
          <h1 id="pos-lock-title" className={staff.title}>
            {name}
          </h1>
          <p className={staff.lead}>The register locked after 10 idle minutes. Enter your password to continue.</p>
        </div>
        <form action={action} className={staff.form}>
          <input type="hidden" name="username" value={username} autoComplete="username" />
          <Field label="Password" required error={state.error}>
            <Input name="password" type="password" autoComplete="current-password" autoFocus required />
          </Field>
          <Button type="submit" variant="action" size="lg" fullWidth pending={pending}>
            Unlock
          </Button>
        </form>
        <form action={signOutStaff} className={staff.footer}>
          <Button type="submit" variant="ghost">
            Sign out
          </Button>
        </form>
        {state.error ? (
          <Notice tone="bad" live className={styles.visuallyHidden}>
            {state.error}
          </Notice>
        ) : null}
      </div>
    </div>
  );
}

/** A register that was already locked when the page loaded: unlocking reloads it. */
export function PosLockGate({ name, username }: { name: string; username: string }) {
  const router = useRouter();
  return <PosLock name={name} username={username} onUnlocked={() => router.refresh()} />;
}
