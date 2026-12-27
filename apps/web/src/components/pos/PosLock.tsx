"use client";

import { useActionState, useEffect, useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, PasswordInput } from "@makola/ui";
import { unlockRegister, type UnlockState } from "@/lib/pos/actions";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { StaffCard } from "@/components/staff/StaffCard";
import staff from "@/components/staff/staff.module.css";
import { useScanner } from "@/components/staff/useScanner";
import styles from "./register.module.css";

/**
 * The idle lock (FR-P-16, ADR-013): after 10 idle minutes the register asks for
 * the cashier's password again. The cart stays as it was underneath. The lock is
 * enforced by the database, not only by this screen. A native dialog, so it covers whatever was
 * open, the tender window too, and nothing of it can be reached or is lost.
 */
export function PosLock({ name, username, onUnlocked }: { name: string; username: string; onUnlocked: () => void }) {
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlockRegister, {});
  useEffect(() => {
    if (state.unlocked) onUnlocked();
  }, [state, onUnlocked]);
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.lockOverlay}
      aria-labelledby="pos-lock-title"
      onCancel={(event) => event.preventDefault()}
      // A browser may close it on a second Escape all the same.
      onClose={() => ref.current?.showModal()}
    >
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
            <PasswordInput name="password" autoComplete="current-password" autoFocus required />
          </Field>
          <Button type="submit" variant="action" size="lg" fullWidth pending={pending}>
            Unlock
          </Button>
        </form>
      </StaffCard>
    </dialog>
  );
}

/** A register that was already locked when the page loaded: unlocking reloads it. */
export function PosLockGate({ name, username }: { name: string; username: string }) {
  const router = useRouter();
  // A scan is not a password, here as on the register (ADR-152).
  useScanner(() => {});
  return <PosLock name={name} username={username} onUnlocked={() => router.refresh()} />;
}
