"use server";

import { redirect } from "next/navigation";
import { getAppUrl, readPublicEnv } from "@makola/config";
import { isStaffLoginEmail, safeNextPath } from "@makola/auth";
import {
  clearSessionCookies,
  createEphemeralClient,
  createSessionClient,
  isStaffClaims,
  type MakolaClaims,
} from "@makola/auth/server";
import {
  beginCustomerAuth,
  endPasswordSession,
  finishCustomerAuth,
  passwordSignIn,
  sendPasswordResetEmail,
  signUpWithPassword,
} from "@makola/database/admin";
import { TURNSTILE_MESSAGE, verifyTurnstile } from "@/lib/security/turnstile";
import { currentCustomerApp, requireCustomer } from "./customer";
import { clientIpHash, emailHash, padResponse } from "./request";

/**
 * Customer accounts (ADR-040; SECURITY §7). Server Actions only: no browser
 * Supabase client ever holds a customer session. Email links return to the
 * customer site that sent them.
 */

export interface CustomerFormState {
  readonly error?: string;
  /** The input the error is shown under; errors about the whole form go under the last one. */
  readonly field?: "firstName" | "email" | "password";
  readonly message?: string;
  /** The address typed, so a failed sign-in keeps it in the field (only ever sent back to its own sender). */
  readonly email?: string;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const INCORRECT = "The email or password is incorrect.";
/** R-38 (ADR-077): too many tries for this email or from this connection. */
const SIGN_IN_THROTTLED = "Too many attempts. Try again in 15 minutes.";
const SIGN_UP_THROTTLED = "Too many sign-up attempts. Try again in an hour.";

function text(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, max) : "";
}

export async function signInCustomer(_previous: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  const email = text(form, "email", 254).trim().toLowerCase();
  const password = text(form, "password", 200);
  const next = safeNextPath(form.get("next"));
  const started = Date.now();
  if (!EMAIL.test(email) || !password || isStaffLoginEmail(email, readPublicEnv())) {
    await padResponse(started, 400);
    return { error: INCORRECT, field: "password", email };
  }
  if ((await verifyTurnstile(form.get("cf-turnstile-response"))) !== "ok") {
    return { error: TURNSTILE_MESSAGE, field: "password", email };
  }

  const attempt = await beginCustomerAuth("sign_in", emailHash(email), await clientIpHash());
  if (!attempt.allowed) {
    await padResponse(started, 400);
    return { error: SIGN_IN_THROTTLED, field: "password", email };
  }

  // Sign in without cookies first, so a staff account never gets a customer cookie.
  // The check goes through the server key (ADR-081), so it works with CAPTCHA on.
  const session = await passwordSignIn(email, password);
  await finishCustomerAuth(attempt.attemptId, Boolean(session));
  if (!session) return { error: INCORRECT, field: "password", email };
  const { data: verified } = await createEphemeralClient().auth.getClaims(session.accessToken);
  if (isStaffClaims((verified?.claims ?? null) as MakolaClaims | null)) {
    await endPasswordSession(session.accessToken);
    return { error: INCORRECT, field: "password", email };
  }
  const client = await createSessionClient("customer");
  const { error: storeError } = await client.auth.setSession({
    access_token: session.accessToken,
    refresh_token: session.refreshToken,
  });
  if (storeError) return { error: "Something went wrong. Try again.", field: "password", email };
  redirect(next ?? "/account");
}

export async function signUpCustomer(_previous: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  const app = await currentCustomerApp();
  const firstName = text(form, "firstName", 40).trim();
  const lastName = text(form, "lastName", 40).trim();
  const name = [firstName, lastName].filter(Boolean).join(" ");
  const email = text(form, "email", 254).trim().toLowerCase();
  const password = text(form, "password", 200);
  if (!firstName || !lastName) return { error: "Enter your first and last name.", field: "firstName" };
  if (!EMAIL.test(email) || isStaffLoginEmail(email, readPublicEnv())) {
    return { error: "Enter a valid email address.", field: "email" };
  }
  if (password.length < 8) return { error: "Use at least 8 characters.", field: "password" };
  if ((await verifyTurnstile(form.get("cf-turnstile-response"))) !== "ok") {
    return { error: TURNSTILE_MESSAGE, field: "password" };
  }
  // Each sign-up sends an email: limit them per address and per connection (R-38).
  if (!(await beginCustomerAuth("sign_up", emailHash(email), await clientIpHash())).allowed) {
    return { error: SIGN_UP_THROTTLED, field: "password" };
  }

  const created = await signUpWithPassword({
    email,
    password,
    displayName: name,
    emailRedirectTo: getAppUrl(app, "/auth/confirm"),
  });
  if (!created.ok) {
    return { error: "Could not create the account. Try signing in.", field: "email" };
  }
  // Only where email confirmation is off (local development): signed in at once.
  if (created.session) {
    const client = await createSessionClient("customer");
    const { error: storeError } = await client.auth.setSession({
      access_token: created.session.accessToken,
      refresh_token: created.session.refreshToken,
    });
    if (!storeError) redirect("/account");
  }
  return { message: `We sent a confirmation link to ${email}. Open it to finish creating your account.` };
}

export async function requestPasswordReset(_previous: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  const app = await currentCustomerApp();
  const email = text(form, "email", 254).trim().toLowerCase();
  const started = Date.now();
  // Staff accounts never receive auth email (synthetic addresses, ADR-040).
  // Throttled requests get the same answer, so the limit reveals nothing (R-38).
  if (EMAIL.test(email) && (await verifyTurnstile(form.get("cf-turnstile-response"))) !== "ok") {
    await padResponse(started, 600);
    return { error: TURNSTILE_MESSAGE, field: "email" };
  }
  if (
    EMAIL.test(email) &&
    !isStaffLoginEmail(email, readPublicEnv()) &&
    (await beginCustomerAuth("reset", emailHash(email), await clientIpHash())).allowed
  ) {
    await sendPasswordResetEmail(email, getAppUrl(app, "/auth/confirm"));
  }
  await padResponse(started, 600);
  return { message: "If an account uses that address, we have sent it a link to choose a new password." };
}

const LINK_TYPES = ["signup", "recovery", "magiclink", "email_change", "email"] as const;
type LinkType = (typeof LINK_TYPES)[number];

/** Second step of an email link: the button on /auth/confirm, so mail scanners cannot use the link. */
export async function confirmEmailLink(form: FormData): Promise<void> {
  const tokenHash = text(form, "token_hash", 200);
  const type = text(form, "type", 20) as LinkType;
  if (!tokenHash || !LINK_TYPES.includes(type)) redirect("/sign-in?link=invalid");

  const client = await createSessionClient("customer");
  const { data, error } = await client.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error || !data.session) redirect("/sign-in?link=invalid");
  if (data.user?.app_metadata?.account_type === "staff") {
    await client.auth.signOut({ scope: "local" });
    await clearSessionCookies("customer");
    redirect("/sign-in?link=invalid");
  }
  redirect(type === "recovery" ? "/account/password" : "/account");
}

export async function updateCustomerPassword(_previous: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  const { client } = await requireCustomer();
  const password = text(form, "password", 200);
  if (password.length < 8) return { error: "Use at least 8 characters.", field: "password" };
  const { error } = await client.auth.updateUser({ password });
  if (error) return { error: "Could not change it. Try a different password.", field: "password" };
  redirect("/account?password=updated");
}

export async function signOutCustomer(): Promise<void> {
  const client = await createSessionClient("customer");
  await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  await clearSessionCookies("customer");
  redirect("/");
}
