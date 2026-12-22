"use client";

import { useActionState } from "react";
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

  if (state.handoff) return <HandoffSubmit {...state.handoff} />;
  if (onward.handoff) return <HandoffSubmit {...onward.handoff} />;
  if (verified) {
    // The same landing as sign-in, never "Choose an app" when an app is available (ADR-060).
    return (
      <form action={continueAction} className={styles.form}>
        <input type="hidden" name="next" value={next ?? ""} />
        <Button type="submit" variant="primary" fullWidth pending={continuing} pendingLabel="Opening">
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
        <p className={styles.lead}>
          Your role needs a second step at sign-in. Install an authenticator app (for example Google Authenticator or
          Microsoft Authenticator) on your phone, then set it up here.
        </p>
        <Button type="submit" variant="primary" fullWidth pending={enrolling} pendingLabel="Preparing">
          Set up authenticator app
        </Button>
      </form>
    );
  }

  return (
    <form action={verify} className={styles.form} noValidate>
      {state.error ? (
        <Notice tone="bad" live>
          {state.error}
        </Notice>
      ) : null}
      {enrolment.qrCode ? (
        <>
          <p className={styles.lead}>
            Scan this code with your authenticator app, then enter the 6-digit code it shows.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URL from Supabase Auth */}
          <img className={styles.qr} src={enrolment.qrCode} alt="QR code for your authenticator app" />
          <p className={styles.footer}>
            Cannot scan? Enter this key: <span className={styles.code}>{enrolment.secret}</span>
          </p>
        </>
      ) : (
        <p className={styles.lead}>Enter the 6-digit code from your authenticator app.</p>
      )}
      <input type="hidden" name="factorId" value={activeFactor} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Authenticator code" required>
        <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} required />
      </Field>
      <Button type="submit" variant="primary" fullWidth pending={verifying} pendingLabel="Checking">
        Verify
      </Button>
    </form>
  );
}
