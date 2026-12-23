"use client";

import { useActionState, useState } from "react";
import { Button, Field, Input, Notice } from "@makola/ui";
import {
  continueToLanding,
  startTotpEnrolment,
  verifyTotp,
  type EnrolmentState,
  type StaffFormState,
} from "@/lib/auth/staff-actions";
import { HandoffSubmit } from "./HandoffSubmit";
import styles from "./staff.module.css";

/**
 * TOTP for staff whose roles need MFA (SECURITY §8): enrolment the first time,
 * then a code at each sign-in. One verification covers the whole session family.
 */
export function MfaPanel({
  factorId,
  next,
  verified,
}: {
  factorId: string | null;
  next: string | null;
  verified: boolean;
}) {
  const [enrolment, enrol, enrolling] = useActionState<EnrolmentState, FormData>(startTotpEnrolment, {});
  const [state, verify, verifying] = useActionState<EnrolmentState, FormData>(verifyTotp, {});
  const [onward, continueAction, continuing] = useActionState<StaffFormState, FormData>(continueToLanding, {});
  const [showKey, setShowKey] = useState(false);

  if (state.handoff) return <HandoffSubmit {...state.handoff} />;
  if (onward.handoff) return <HandoffSubmit {...onward.handoff} />;
  if (verified) {
    // The same landing as sign-in, never "Choose an app" when an app is available (ADR-060).
    return (
      <form action={continueAction} className={styles.form}>
        <input type="hidden" name="next" value={next ?? ""} />
        <Button type="submit" variant="action" size="lg" fullWidth pending={continuing} pendingLabel="Opening">
          Continue
        </Button>
      </form>
    );
  }

  const activeFactor = factorId ?? enrolment.factorId ?? null;

  if (!activeFactor) {
    return (
      <form action={enrol} className={styles.form}>
        {enrolment.error ? (
          <Notice tone="bad" live>
            {enrolment.error}
          </Notice>
        ) : null}
        <p className={styles.lead}>Use an authenticator app on your phone.</p>
        <Button type="submit" variant="action" size="lg" fullWidth pending={enrolling} pendingLabel="Preparing">
          Set up authenticator app
        </Button>
      </form>
    );
  }

  return (
    <form action={verify} className={styles.form} noValidate>
      {enrolment.qrCode ? (
        <>
          <p className={styles.lead}>{showKey ? "Type this key into the app." : "Scan with your authenticator app."}</p>
          {/* The key takes the QR code's place, so the card keeps its size and never moves. */}
          <div className={styles.scan} data-view={showKey ? "key" : "qr"}>
            {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URL from Supabase Auth */}
            <img className={styles.qr} src={enrolment.qrCode} alt="QR code for your authenticator app" />
            <span className={styles.key}>{enrolment.secret}</span>
          </div>
          <button type="button" className={styles.scanToggle} onClick={() => setShowKey(!showKey)}>
            {showKey ? "Show the QR code" : "Cannot scan?"}
          </button>
        </>
      ) : null}
      <input type="hidden" name="factorId" value={activeFactor} />
      <input type="hidden" name="next" value={next ?? ""} />
      <div className={styles.codeEntry} data-row={enrolment.qrCode ? true : undefined}>
        <Field
          label={<span className="sr-only">Authenticator code</span>}
          error={state.error}
          className={styles.codeField}
        >
          <Input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="6-digit code"
            required
          />
        </Field>
        <Button type="submit" variant="action" size="lg" fullWidth pending={verifying} pendingLabel="Checking">
          Verify
        </Button>
      </div>
    </form>
  );
}
