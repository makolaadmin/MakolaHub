import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseSecretKey, readSupabaseServerEnv } from "./env";
import type { Database } from "./types.gen";

/**
 * The only place the secret key is read (CLAUDE.md, SECURITY §8). It bypasses RLS,
 * so this module exports named operations, never the client itself. Each operation
 * does one thing that RLS cannot express; its caller must already have checked the
 * user's permission. Never import this from a client component, a device-facing
 * route or anything sent to a browser; the `server-only` import fails such a build.
 */
function adminClient(): SupabaseClient<Database> {
  const { url } = readSupabaseServerEnv();
  const secret = parseSecretKey(process.env.SUPABASE_SECRET_KEY, "SUPABASE_SECRET_KEY");
  return createClient<Database>(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Generated paths only (DATABASE_DESIGN §4 product_images; SECURITY §7). */
const PRODUCT_IMAGE_PATH =
  /^products\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$/;

/**
 * Removes a product image file whose database row has been deleted, for example
 * when a re-encode or the metadata insert failed after the upload.
 */
export async function deleteStorageObject(bucket: "product-images", path: string): Promise<void> {
  if (!PRODUCT_IMAGE_PATH.test(path)) throw new Error("deleteStorageObject: not a generated product image path");
  const { error } = await adminClient().storage.from(bucket).remove([path]);
  if (error) throw new Error(`deleteStorageObject: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Staff sign-in, session families and workspace handoff (ADR-040, ADR-047;
// SECURITY §8, §12.4). The caller is the web server's sign-in or handoff code;
// each step's checks also run in the database function it calls.
// ---------------------------------------------------------------------------

function api() {
  return adminClient().schema("api");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(operation: string, message: string): never {
  throw new Error(`${operation}: ${message}`);
}

/**
 * True when the secret key is set and this project accepts it: one cheap call to a
 * function only that key may run. /api/health reports it, so a missing or mistyped
 * key, or another project's key, fails the deploy check instead of every sign-in.
 */
export async function secretKeyWorks(): Promise<boolean> {
  try {
    const { error } = await api().rpc("first_admin_needed").abortSignal(AbortSignal.timeout(4000));
    return !error;
  } catch {
    return false;
  }
}

export interface StaffSignInStart {
  readonly attemptId: number | null;
  readonly allowed: boolean;
  /** The synthetic login address, or null for an unknown, inactive or throttled username. */
  readonly loginEmail: string | null;
}

/** Records a username sign-in attempt, applies throttling and resolves the login address. */
export async function beginStaffSignIn(username: string, ipHash: string | null): Promise<StaffSignInStart> {
  const { data, error } = await api().rpc("staff_sign_in_begin", { p_username: username, p_ip_hash: ipHash ?? "" });
  if (error) fail("beginStaffSignIn", error.message);
  const result = data as { attempt_id: number | null; allowed: boolean; login_email: string | null };
  return { attemptId: result.attempt_id, allowed: result.allowed, loginEmail: result.login_email };
}

export async function finishStaffSignIn(attemptId: number, succeeded: boolean): Promise<void> {
  const { error } = await api().rpc("staff_sign_in_finish", { p_attempt_id: attemptId, p_succeeded: succeeded });
  if (error) fail("finishStaffSignIn", error.message);
}

// ---------------------------------------------------------------------------
// Password sign-in, sign-up and reset run through this server (ADR-081). With
// CAPTCHA protection on at Supabase Auth, a request that carries only the
// publishable key is refused unless it has a Turnstile token, while a request
// with the server key passes. So the app's throttles and its own Turnstile check
// cannot be skipped by calling Supabase Auth directly, and the till needs no
// widget. Each call uses its own client, which is dropped afterwards: the session
// it receives never stays on a client that holds the server key.
// ---------------------------------------------------------------------------

export interface PasswordSession {
  readonly accessToken: string;
  readonly refreshToken: string;
}

/**
 * Checks an email and password with Supabase Auth and returns the new session, or
 * null when they are wrong. The caller has already applied its sign-in throttle and
 * still decides what the session may be used for (customer or staff, which host).
 */
export async function passwordSignIn(email: string, password: string): Promise<PasswordSession | null> {
  const { data, error } = await adminClient().auth.signInWithPassword({ email, password });
  if (error || !data.session) return null;
  return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

/** Ends one session that `passwordSignIn` created and the caller will not keep. */
export async function endPasswordSession(accessToken: string): Promise<void> {
  await adminClient()
    .auth.admin.signOut(accessToken, "local")
    .catch(() => undefined);
}

/**
 * Creates a customer account. Supabase sends the confirmation email; `session` is
 * set only where confirmation is off (local development). The caller has checked
 * the address is not a staff login address and has applied Turnstile and its limit.
 */
export async function signUpWithPassword(input: {
  email: string;
  password: string;
  displayName: string;
  emailRedirectTo: string;
}): Promise<{ ok: boolean; session: PasswordSession | null }> {
  const { data, error } = await adminClient().auth.signUp({
    email: input.email,
    password: input.password,
    options: { emailRedirectTo: input.emailRedirectTo, data: { display_name: input.displayName } },
  });
  if (error) return { ok: false, session: null };
  return {
    ok: true,
    session: data.session ? { accessToken: data.session.access_token, refreshToken: data.session.refresh_token } : null,
  };
}

/** Asks Supabase Auth to email a password-reset link. Silent on an unknown address. */
export async function sendPasswordResetEmail(email: string, redirectTo: string): Promise<void> {
  await adminClient().auth.resetPasswordForEmail(email, { redirectTo });
}

export type CustomerAuthKind = "sign_in" | "sign_up" | "reset";

export interface CustomerAuthStart {
  readonly attemptId: number;
  readonly allowed: boolean;
}

/**
 * Customer sign-in, sign-up and reset throttle (R-38, ADR-077). Supabase Auth sees
 * only this server's address, so the limit per visitor lives here. Both arguments
 * are SHA-256 hex digests: the email and the address are never sent or stored.
 */
export async function beginCustomerAuth(
  kind: CustomerAuthKind,
  emailHash: string,
  ipHash: string | null,
): Promise<CustomerAuthStart> {
  const { data, error } = await api().rpc("customer_auth_begin", {
    p_kind: kind,
    p_email_hash: emailHash,
    p_ip_hash: ipHash ?? "",
  });
  if (error) fail("beginCustomerAuth", error.message);
  const result = data as { attempt_id: number; allowed: boolean };
  return { attemptId: result.attempt_id, allowed: result.allowed };
}

export async function finishCustomerAuth(attemptId: number, succeeded: boolean): Promise<void> {
  const { error } = await api().rpc("customer_auth_finish", { p_attempt_id: attemptId, p_succeeded: succeeded });
  if (error) fail("finishCustomerAuth", error.message);
}

/** Registers a new staff session and starts its family. Returns the family id. */
export async function startStaffSessionFamily(sessionId: string, app: "admin" | "pos"): Promise<string> {
  const { data, error } = await api().rpc("staff_session_start", { p_session_id: sessionId, p_app: app });
  if (error) fail("startStaffSessionFamily", error.message);
  return data as string;
}

export interface RedeemedHandoff {
  readonly familyId: string;
  readonly staffMemberId: string;
  readonly loginEmail: string;
  readonly workspaceKey: string;
  readonly divisionId: string | null;
  readonly divisionCode: string | null;
  readonly locationId: string | null;
}

/**
 * Redeems a handoff secret for this application. Returns null when the database
 * refuses it (unknown, used, expired, another application, family ended,
 * employee inactive or no longer authorized); the reason is not shown to the user.
 */
export async function redeemWorkspaceHandoff(
  secret: string,
  targetApp: "admin" | "pos",
): Promise<RedeemedHandoff | null> {
  const { data, error } = await api().rpc("redeem_workspace_handoff", { p_secret: secret, p_target_app: targetApp });
  if (error) {
    if (error.message.startsWith("MAKOLA_HANDOFF_INVALID")) return null;
    fail("redeemWorkspaceHandoff", error.message);
  }
  const r = data as {
    family_id: string;
    staff_member_id: string;
    login_email: string;
    workspace_key: string;
    division_id: string | null;
    division_code: string | null;
    location_id: string | null;
  };
  return {
    familyId: r.family_id,
    staffMemberId: r.staff_member_id,
    loginEmail: r.login_email,
    workspaceKey: r.workspace_key,
    divisionId: r.division_id,
    divisionCode: r.division_code,
    locationId: r.location_id,
  };
}

export interface MintedSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly sessionId: string;
}

/**
 * Creates a new Supabase session for a staff account without its password, for
 * the target host of a handoff that the database has just redeemed. It generates
 * a one-time sign-in token for the synthetic address (no email is sent: staff
 * addresses are non-deliverable and generateLink does not send) and verifies it
 * at once on a storage-less client. Refuses anything but a staff account.
 */
export async function mintStaffSession(loginEmail: string): Promise<MintedSession> {
  // Supabase keeps one pending sign-in token per user, so two handoffs of the same
  // employee at the same moment (two tabs) can replace each other's token. Retry.
  for (let attempt = 1; ; attempt++) {
    try {
      return await mintOnce(loginEmail);
    } catch (error) {
      const expired = error instanceof Error && /invalid or has expired/i.test(error.message);
      if (!expired || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 150));
    }
  }
}

async function mintOnce(loginEmail: string): Promise<MintedSession> {
  const { data: link, error } = await adminClient().auth.admin.generateLink({ type: "magiclink", email: loginEmail });
  if (error) fail("mintStaffSession", error.message);
  if (link.user.app_metadata?.account_type !== "staff") fail("mintStaffSession", "not a staff account");

  const { url, publishableKey } = readSupabaseServerEnv();
  const verifier = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error: verifyError } = await verifier.auth.verifyOtp({
    type: "email",
    token_hash: link.properties.hashed_token,
  });
  if (verifyError || !data.session) fail("mintStaffSession", verifyError?.message ?? "no session");
  const claims = JSON.parse(Buffer.from(data.session.access_token.split(".")[1] ?? "", "base64url").toString()) as {
    session_id?: string;
  };
  if (!claims.session_id) fail("mintStaffSession", "session id missing from the token");
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    sessionId: claims.session_id,
  };
}

/** Adds a minted session to the family of the redeemed handoff. */
export async function joinStaffSessionFamily(sessionId: string, familyId: string, app: "admin" | "pos"): Promise<void> {
  const { error } = await api().rpc("staff_session_join", {
    p_session_id: sessionId,
    p_family_id: familyId,
    p_app: app,
  });
  if (error) fail("joinStaffSessionFamily", error.message);
}

/**
 * Lifts the POS idle lock of one session (FR-P-16). The caller has just checked
 * the cashier's password again for that session's own account.
 */
export async function unlockPosSession(sessionId: string): Promise<void> {
  const { error } = await api().rpc("pos_unlock", { p_session_id: sessionId });
  if (error) fail("unlockPosSession", error.message);
}

// ---------------------------------------------------------------------------
// The stock tablet (ADR-156). It signs in with a device token and a PIN, never as a
// staff account, so these two steps need the secret key.
// ---------------------------------------------------------------------------

/**
 * Sets an employee's 4-digit tablet PIN. The caller has just checked that person's
 * password. Resolves to why the PIN was refused, or null when it is set.
 */
export async function setTabletPin(authUserId: string, pin: string): Promise<string | null> {
  if (!UUID.test(authUserId)) fail("setTabletPin", "not an account id");
  const { error } = await api().rpc("set_tablet_pin", { p_auth_user_id: authUserId, p_pin: pin });
  if (!error) return null;
  if (/^MAKOLA_(INVALID_INPUT|FORBIDDEN|NOT_OWNER): /.test(error.message)) return error.message;
  return fail("setTabletPin", error.message);
}

const INVOICE_PAGE_PATH =
  /^deliveries\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|pdf)$/;

/**
 * Stores one page of a delivery's invoice scanned at the tablet. The caller has asked the
 * database whether the person there may receive at the outlet in the path.
 */
export async function storeInvoicePage(path: string, data: Buffer, contentType: string): Promise<boolean> {
  if (!INVOICE_PAGE_PATH.test(path)) throw new Error("storeInvoicePage: not a generated invoice path");
  const { error } = await adminClient()
    .storage.from("stock-invoices")
    .upload(path, data, { contentType, upsert: false });
  return !error;
}

// ---------------------------------------------------------------------------
// Staff accounts (M3.3, ADR-073; SECURITY §8). The admin's own session has already
// passed the database checks (api.check_new_staff, api.begin_staff_password_reset,
// api.begin_staff_mfa_reset); these only do what needs the secret key: create the
// sign-in account, set a password and remove an authenticator. Each refuses anything
// but a staff account.
// ---------------------------------------------------------------------------

async function requireStaffAuthUser(operation: string, authUserId: string): Promise<void> {
  if (!UUID.test(authUserId)) fail(operation, "not an account id");
  const { data, error } = await adminClient().auth.admin.getUserById(authUserId);
  if (error || !data.user) fail(operation, error?.message ?? "no such account");
  if (data.user.app_metadata?.account_type !== "staff") fail(operation, "not a staff account");
}

/**
 * Creates the sign-in account of a new employee: the synthetic, non-deliverable
 * address `{staffMemberId}@{loginDomain}`, account_type staff, the temporary password.
 * Returns the account id for api.create_staff_member.
 */
export async function createStaffAuthUser(
  staffMemberId: string,
  loginDomain: string,
  password: string,
): Promise<string> {
  if (!UUID.test(staffMemberId) || !/^staff-login\.[a-z0-9.-]+$/.test(loginDomain)) {
    fail("createStaffAuthUser", "invalid staff id or login domain");
  }
  const { data, error } = await adminClient().auth.admin.createUser({
    email: `${staffMemberId}@${loginDomain}`,
    password,
    email_confirm: true,
    app_metadata: { account_type: "staff" },
  });
  if (error || !data.user) fail("createStaffAuthUser", error?.message ?? "no account");
  return data.user.id;
}

/** Removes a staff sign-in account that never got its staff row (a failed invitation). */
export async function deleteUnusedStaffAuthUser(authUserId: string): Promise<void> {
  await requireStaffAuthUser("deleteUnusedStaffAuthUser", authUserId);
  const { count } = await adminClient()
    .schema("public")
    .from("staff_members")
    .select("id", { count: "exact", head: true })
    .eq("auth_user_id", authUserId);
  if (count) fail("deleteUnusedStaffAuthUser", "the account belongs to an employee");
  const { error } = await adminClient().auth.admin.deleteUser(authUserId);
  if (error) fail("deleteUnusedStaffAuthUser", error.message);
}

/** Sets a staff account's password: a temporary one after a reset, or the one the employee chose. */
export async function setStaffPassword(authUserId: string, password: string): Promise<void> {
  await requireStaffAuthUser("setStaffPassword", authUserId);
  const { error } = await adminClient().auth.admin.updateUserById(authUserId, { password });
  if (error) fail("setStaffPassword", error.message);
}

/**
 * Removes every authenticator of a staff account, for an employee who lost their phone
 * (migration 0061). The admin's own session has already passed api.begin_staff_mfa_reset,
 * which signed the employee out everywhere; they set one up again at next sign-in when
 * their permissions need it. Through the Auth admin API only, never SQL on auth.mfa_factors.
 * Returns how many were removed.
 */
export async function removeStaffMfaFactors(authUserId: string): Promise<number> {
  await requireStaffAuthUser("removeStaffMfaFactors", authUserId);
  const mfa = adminClient().auth.admin.mfa;
  const { data, error } = await mfa.listFactors({ userId: authUserId });
  if (error || !data) fail("removeStaffMfaFactors", error?.message ?? "the factors could not be listed");
  for (const factor of data.factors) {
    const { error: removeError } = await mfa.deleteFactor({ userId: authUserId, id: factor.id });
    if (removeError) fail("removeStaffMfaFactors", removeError.message);
  }
  return data.factors.length;
}

/** Records that the employee chose their own password: they become active and their permissions count. */
export async function recordStaffPasswordChanged(authUserId: string): Promise<void> {
  const { error } = await api().rpc("staff_password_changed", { p_auth_user_id: authUserId });
  if (error) fail("recordStaffPasswordChanged", error.message);
}

// ---------------------------------------------------------------------------
// Guest orders (ADR-130). Only the server places them, after its Turnstile check: the
// anon role cannot call api.place_order, so a script with the publishable key cannot
// skip the check. The database limits guest orders per network address (the hash the
// caller passes) and per location, and prices and checks everything as for any order.
// ---------------------------------------------------------------------------

export type GuestOrderAnswer =
  | { readonly ok: true; readonly result: { readonly order_ref: string; readonly public_token: string | null } }
  | { readonly ok: false; readonly message: string };

/**
 * Places a guest's online order. `clientHash` is the SHA-256 of the visitor's address
 * (`clientIpHash()`), or null when the host gives none. A refusal comes back as the
 * database's message (`MAKOLA_…`), for the checkout to explain; nothing is thrown.
 */
export async function placeGuestOrder(payload: object, clientHash: string | null): Promise<GuestOrderAnswer> {
  const { data, error } = await api().rpc("place_guest_order", {
    p: payload as never,
    ...(clientHash ? { p_client_hash: clientHash } : {}),
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true, result: data as { order_ref: string; public_token: string | null } };
}

// ---------------------------------------------------------------------------
// Online card payments (ADR-074). Called by the web server's Stripe code only: the
// webhook (after its signature check), the payments job (after its shared-secret
// check) and the Pay page (after it has checked, with the customer's own session or
// guest token, that the customer sees the order). Each database function checks the
// amount, currency, mode and order again.
// ---------------------------------------------------------------------------

export interface CardPaymentRecord {
  readonly payment_id: string;
  readonly order_id: string;
  readonly order_ref: string;
  readonly status: string;
  readonly amount_cents: number;
  readonly currency: string;
  readonly expires_at: string;
  readonly intent_id: string | null;
  readonly livemode: boolean | null;
  readonly provider_state: string | null;
  readonly contact_email: string | null;
  readonly location_name: string | null;
}

/** The card payment the server makes or resumes a PaymentIntent for. */
export async function getCardPayment(paymentId: string): Promise<CardPaymentRecord | null> {
  const { data, error } = await api().rpc("card_payment", { p_payment_id: paymentId });
  if (error) fail("getCardPayment", error.message);
  return (data as unknown as CardPaymentRecord | null) ?? null;
}

/** Records the PaymentIntent made for a payment (amount, currency and mode checked). */
export async function attachPaymentIntent(input: {
  paymentId: string;
  intentId: string;
  livemode: boolean;
  amountCents: number;
  currency: string;
}): Promise<CardPaymentRecord> {
  const { data, error } = await api().rpc("attach_payment_intent", {
    p_payment_id: input.paymentId,
    p_intent_id: input.intentId,
    p_livemode: input.livemode,
    p_amount_cents: input.amountCents,
    p_currency: input.currency,
  });
  if (error) fail("attachPaymentIntent", error.message);
  return data as unknown as CardPaymentRecord;
}

export interface PaymentEventOutcome {
  readonly outcome: "applied" | "ignored" | "rejected" | "refund_required" | "duplicate";
  readonly detail?: string | null;
  readonly payment_id?: string | null;
  readonly order_id?: string | null;
  readonly refund_id?: string | null;
}

/** Applies one translated provider event, exactly once (api.apply_payment_event). */
export async function applyPaymentEvent(event: object): Promise<PaymentEventOutcome> {
  const { data, error } = await api().rpc("apply_payment_event", { p: event as never });
  if (error) fail("applyPaymentEvent", error.message);
  return data as unknown as PaymentEventOutcome;
}

export interface PaymentWork {
  readonly payments: ReadonlyArray<{
    payment_id: string;
    order_id: string;
    intent_id: string | null;
    status: string;
    amount_cents: number;
    currency: string;
    livemode: boolean | null;
  }>;
  readonly refunds: ReadonlyArray<{
    refund_id: string;
    payment_id: string;
    order_id: string;
    status: string;
    intent_id: string | null;
    livemode: boolean | null;
    refund_reference: string | null;
    amount_cents: number;
    currency: string;
    idempotency_key: string;
    attempts: number;
    created_at: string;
  }>;
}

/** Claims due payment checks and refunds (leased, so a second run does not repeat them). */
export async function claimPaymentWork(limit = 20): Promise<PaymentWork> {
  const { data, error } = await api().rpc("claim_payment_work", { p_limit: limit });
  if (error) fail("claimPaymentWork", error.message);
  return data as unknown as PaymentWork;
}

/** Cancels an expired order whose payment never reached Stripe. */
export async function expireCardPayment(paymentId: string): Promise<boolean> {
  const { data, error } = await api().rpc("expire_card_payment", { p_payment_id: paymentId });
  if (error) fail("expireCardPayment", error.message);
  return (data as { expired: boolean }).expired;
}

export type RefundAttempt =
  | { ok: true; status: string; provider_reference: string; amount: number; failure?: string | null }
  | { ok: false; error: string; final?: boolean };

/** Records the outcome of one refund call to Stripe (retries are scheduled in the database). */
export async function recordRefundAttempt(refundId: string, attempt: RefundAttempt): Promise<{ status: string }> {
  const { data, error } = await api().rpc("record_refund_attempt", { p_refund_id: refundId, p: attempt as never });
  if (error) fail("recordRefundAttempt", error.message);
  return data as unknown as { status: string };
}
