"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input } from "@makola/ui";
import { unlockRegister, type UnlockState } from "@/lib/pos/actions";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { StaffCard } from "@/components/staff/StaffCard";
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
      <StaffCard
        appLabel="Makola POS"
        title={name}
        titleId="pos-lock-title"
        lead="Register locked"
        foot={
          <form action={signOutStaff}>
            <Button type="submit" variant="ghost" size="sm">
              Sign out
            </Button>
          </form>
        }
      >
        <form action={action} className={staff.form}>
          <input type="hidden" name="username" value={username} autoComplete="username" />
          <Field label="Password" error={state.error}>
            <Input name="password" type="password" autoComplete="current-password" autoFocus required />
          </Field>
          <Button type="submit" variant="action" size="lg" fullWidth pending={pending}>
            Unlock
          </Button>
        </form>
      </StaffCard>
    </div>
  );
}

/** A register that was already locked when the page loaded: unlocking reloads it. */
export function PosLockGate({ name, username }: { name: string; username: string }) {
  const router = useRouter();
  return <PosLock name={name} username={username} onUnlocked={() => router.refresh()} />;
}
