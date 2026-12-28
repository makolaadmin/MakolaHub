"use client";

import { useActionState } from "react";
import { Button, Field, Input } from "@makola/ui";
import { StaffCard } from "@/components/staff/StaffCard";
import staff from "@/components/staff/staff.module.css";
import { pairTablet, type PairState } from "@/lib/tablet/actions";

/** Pairing the stock tablet with the one-time code from Admin → Devices (ADR-156). */
export function PairForm() {
  const [state, action, pending] = useActionState<PairState, FormData>(pairTablet, {});
  return (
    <main className={staff.centered}>
      <StaffCard appLabel="Stock tablet" title="Pair this tablet" lead="Ask the admin for a code.">
        <form action={action} className={staff.form}>
          <div className={staff.codeField}>
            <Field label="Pairing code" error={state.error}>
              <Input
                name="code"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={9}
                placeholder="8-character code"
                autoFocus
                required
              />
            </Field>
          </div>
          <Button type="submit" variant="action" size="lg" fullWidth pending={pending} pendingLabel="Pairing…">
            Pair tablet
          </Button>
        </form>
      </StaffCard>
    </main>
  );
}
