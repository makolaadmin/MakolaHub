"use client";

import { useActionState } from "react";
import { Button, Field, Input, Notice } from "@makola/ui";
import {
  requestPasswordReset,
  signInCustomer,
  signUpCustomer,
  updateCustomerPassword,
  type CustomerFormState,
} from "@/lib/auth/customer-actions";
import { Turnstile } from "@/components/security/Turnstile";
import styles from "./customer.module.css";

/** The error for one input, shown under it by Field (owner request, 2026-12-22). */
function errorFor(state: CustomerFormState, field: NonNullable<CustomerFormState["field"]>): string | undefined {
  return state.error && (state.field ?? "password") === field ? state.error : undefined;
}

/** A finished form's answer (a link sent). Errors are shown under their input instead. */
function Feedback({ state }: { state: CustomerFormState }) {
  if (state.message) {
    return (
      <Notice tone="good" live>
        {state.message}
      </Notice>
    );
  }
  return null;
}

export function SignInForm({ next, turnstileSiteKey }: { next: string | null; turnstileSiteKey: string | null }) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(signInCustomer, {});
  return (
    <form action={action} className={styles.form} noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" required error={errorFor(state, "email")}>
        <Input name="email" type="email" autoComplete="email" required defaultValue={state.email} />
      </Field>
      <Field label="Password" required error={errorFor(state, "password")}>
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Turnstile siteKey={turnstileSiteKey} action="sign_in" resetKey={state} />
      <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Signing in">
        Sign in
      </Button>
    </form>
  );
}

export function SignUpForm({ turnstileSiteKey }: { turnstileSiteKey: string | null }) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(signUpCustomer, {});
  if (state.message) return <Feedback state={state} />;
  return (
    <form action={action} className={styles.form} noValidate>
      <div className={styles.nameRow}>
        <Field label="First name" required error={errorFor(state, "firstName")}>
          <Input name="firstName" autoComplete="given-name" maxLength={40} required />
        </Field>
        <Field label="Last name" required>
          <Input name="lastName" autoComplete="family-name" maxLength={40} required />
        </Field>
      </div>
      <Field label="Email" required error={errorFor(state, "email")}>
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" hint="At least 8 characters." required error={errorFor(state, "password")}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Turnstile siteKey={turnstileSiteKey} action="sign_up" resetKey={state} />
      <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Creating account">
        Create account
      </Button>
    </form>
  );
}

export function ForgotPasswordForm({ turnstileSiteKey }: { turnstileSiteKey: string | null }) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(requestPasswordReset, {});
  if (state.message) return <Feedback state={state} />;
  return (
    <form action={action} className={styles.form} noValidate>
      <Field label="Email" required error={errorFor(state, "email")}>
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Turnstile siteKey={turnstileSiteKey} action="reset" resetKey={state} />
      <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Sending">
        Send reset link
      </Button>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(updateCustomerPassword, {});
  return (
    <form action={action} className={styles.form} noValidate>
      <Field label="New password" hint="At least 8 characters." required error={errorFor(state, "password")}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Button type="submit" variant="primary" fullWidth pending={pending} pendingLabel="Saving">
        Save password
      </Button>
    </form>
  );
}
