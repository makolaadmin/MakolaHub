"use client";

import { useActionState } from "react";
import { Button, Field, Input } from "@makola/ui";
import { forgetTill, pairTill, type PairState } from "@/lib/pos/actions";
import { signOutStaff } from "@/lib/auth/staff-actions";
import type { TerminalState } from "@/lib/pos/types";
import { StaffCard } from "@/components/staff/StaffCard";
import staff from "@/components/staff/staff.module.css";

/**
 * Shown instead of the register when this location takes orders only from a
 * registered till (ADR-031) and this device is not one, or was disconnected.
 */
export function PosTillRequired({ state, location }: { state: TerminalState; location: string | null }) {
  const revoked = state === "revoked";
  return (
    <main className={staff.centered}>
      <StaffCard
        appLabel="Makola POS"
        title={revoked ? "This till was disconnected" : "This device is not a till"}
        lead={location}
        foot={
          <form action={signOutStaff}>
            <Button type="submit" variant="ghost" size="sm">
              Sign out
            </Button>
          </form>
        }
      >
        <div className={staff.form}>
          {revoked ? (
            <form action={forgetTill}>
              <Button type="submit" variant="action" size="lg" fullWidth>
                Pair again
              </Button>
            </form>
          ) : (
            <form action="/pair" method="get">
              <Button type="submit" variant="action" size="lg" fullWidth>
                Enter till code
              </Button>
            </form>
          )}
        </div>
      </StaffCard>
    </main>
  );
}

/** Pairing a till with the one-time code from Admin → Devices (no sign-in needed: the code is the proof). */
export function PosPairForm() {
  const [state, action, pending] = useActionState<PairState, FormData>(pairTill, {});
  return (
    <main className={staff.centered}>
      <StaffCard appLabel="Makola POS" title="Pair this till" lead="Ask a manager for a till code.">
        <form action={action} className={staff.form} noValidate>
          <Field label={<span className="sr-only">Pairing code</span>} error={state.error} className={staff.codeField}>
            <Input
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={9}
              placeholder="8-character code"
              required
            />
          </Field>
          <Button type="submit" variant="action" size="lg" fullWidth pending={pending} pendingLabel="Pairing">
            Pair till
          </Button>
        </form>
      </StaffCard>
    </main>
  );
}
