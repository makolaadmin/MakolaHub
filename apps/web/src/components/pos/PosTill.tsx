"use client";

import { useActionState } from "react";
import { MonitorSmartphone } from "lucide-react";
import { Button, Field, Input, Notice } from "@makola/ui";
import { forgetTill, pairTill, type PairState } from "@/lib/pos/actions";
import { signOutStaff } from "@/lib/auth/staff-actions";
import type { TerminalState } from "@/lib/pos/types";
import staff from "@/components/staff/staff.module.css";

/**
 * Shown instead of the register when this location takes orders only from a
 * registered till (ADR-031) and this device is not one, or was disconnected.
 */
export function PosTillRequired({ state, location }: { state: TerminalState; location: string | null }) {
  const revoked = state === "revoked";
  return (
    <main className={staff.centered}>
      <div className={staff.card}>
        <div className={staff.brand}>
          <p className={staff.eyebrow}>
            <MonitorSmartphone aria-hidden="true" size={14} /> {location ?? "Makola POS"}
          </p>
          <h1 className={staff.title}>{revoked ? "This till was disconnected" : "This device is not a till"}</h1>
          <p className={staff.lead}>
            {revoked
              ? "A manager disconnected this till in Admin → Devices. To use this device again, a manager adds a new till and gives you its code."
              : "Orders here are taken only on a registered till. A manager adds a POS till in Admin → Devices and gives you its pairing code. Any computer, laptop or tablet can be paired."}
          </p>
        </div>
        <div className={staff.form}>
          {revoked ? (
            <form action={forgetTill}>
              <Button type="submit" variant="primary" fullWidth>
                Pair this device again
              </Button>
            </form>
          ) : (
            <form action="/pair" method="get">
              <Button type="submit" variant="primary" fullWidth>
                Enter a pairing code
              </Button>
            </form>
          )}
          <form action={signOutStaff}>
            <Button type="submit" variant="ghost" fullWidth>
              Sign out
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}

/** Pairing a till with the one-time code from Admin → Devices (no sign-in needed: the code is the proof). */
export function PosPairForm() {
  const [state, action, pending] = useActionState<PairState, FormData>(pairTill, {});
  return (
    <main className={staff.centered}>
      <div className={staff.card}>
        <div className={staff.brand}>
          <p className={staff.eyebrow}>Makola POS</p>
          <h1 className={staff.title}>Pair this till</h1>
          <p className={staff.lead}>
            Ask a manager for a POS till code in Admin → Devices. Codes work once, for 10 minutes.
          </p>
        </div>
        <form action={action} className={staff.form}>
          {state.error ? (
            <Notice tone="bad" live>
              {state.error}
            </Notice>
          ) : null}
          <Field label="Pairing code" required>
            <Input
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={9}
              placeholder="XXXX-XXXX"
              required
            />
          </Field>
          <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Pairing">
            Pair till
          </Button>
        </form>
      </div>
    </main>
  );
}
