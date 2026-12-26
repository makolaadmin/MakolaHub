import { redirect } from "next/navigation";
import { APPS, getAppUrl } from "@makola/config";
import { safeNextPath } from "@makola/auth";
import { Button, Notice } from "@makola/ui";
import { confirmEmailLink, signOutCustomer } from "@/lib/auth/customer-actions";
import { currentCustomerApp, getCustomer, requireCustomer } from "@/lib/auth/customer";
import { AuthCard } from "./AuthCard";
import { GoogleButton } from "./GoogleButton";
import { ForgotPasswordForm, NewPasswordForm, SignInForm, SignUpForm } from "./forms";
import styles from "./customer.module.css";
import { turnstileSiteKey } from "@/lib/security/turnstile";

/**
 * Customer account pages shared by the main site, `kitchen.` and `store.`
 * (ADR-040, ADR-051). Staff never
 * sign in here, and these screens do not mention staff (owner request, 2026-12-22).
 */

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function siteLabel(): Promise<string> {
  return APPS[await currentCustomerApp()].label;
}

/** Where else the same account works, seen from the current site. */
const ALSO_WORKS: Record<Awaited<ReturnType<typeof currentCustomerApp>>, string> = {
  landing: "Your account works on Makola Kitchen and Makola Store.",
  kitchen: "Your account also works on Makola Store and the Makola Marketplace site.",
  store: "Your account also works on Makola Kitchen and the Makola Marketplace site.",
};

export async function CustomerSignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next));
  if (await getCustomer()) redirect(next ?? "/account");
  return (
    <AuthCard site={await siteLabel()} title="Sign in">
      {first(params.link) === "invalid" ? (
        <Notice tone="warn">That link has expired or was already used. Sign in, or ask for a new link.</Notice>
      ) : null}
      {first(params.google) === "failed" ? (
        <Notice tone="warn">Google sign-in did not finish. Try again, or sign in with your email.</Notice>
      ) : null}
      <GoogleButton next={next} />
      <SignInForm next={next} turnstileSiteKey={turnstileSiteKey()} />
      <p className={styles.links}>
        <a href="/forgot-password">Forgot your password?</a>
        <span>
          New here? <a href="/sign-up">Create an account</a>
        </span>
      </p>
    </AuthCard>
  );
}

export async function CustomerSignUpPage() {
  if (await getCustomer()) redirect("/account");
  return (
    <AuthCard site={await siteLabel()} title="Create your account">
      <GoogleButton />
      <SignUpForm turnstileSiteKey={turnstileSiteKey()} />
      <p className={styles.agree}>
        By creating an account you agree to our <a href={getAppUrl("landing", "/terms")}>terms</a> and{" "}
        <a href={getAppUrl("landing", "/privacy")}>privacy notice</a>.
      </p>
      <p className={styles.links}>
        <span>
          Already have an account? <a href="/sign-in">Sign in</a>
        </span>
        <span>One account works for both Makola Kitchen and Makola Store.</span>
      </p>
    </AuthCard>
  );
}

export async function CustomerForgotPasswordPage() {
  return (
    <AuthCard site={await siteLabel()} title="Reset your password">
      <ForgotPasswordForm turnstileSiteKey={turnstileSiteKey()} />
      <p className={styles.links}>
        <a href="/sign-in">Back to sign-in</a>
      </p>
    </AuthCard>
  );
}

export async function CustomerAccountPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const customer = await requireCustomer();
  return (
    <AuthCard site={await siteLabel()} title="Your account">
      {first(params.password) === "updated" ? <Notice tone="good">Your password has been changed.</Notice> : null}
      <dl className={styles.detail}>
        <dt>Name</dt>
        <dd>{customer.displayName ?? "—"}</dd>
        <dt>Email</dt>
        <dd>{customer.email ?? "—"}</dd>
      </dl>
      <YourPoints program={await myRewards(customer.client)} />
      <RecentOrders orders={await recentOrders(customer.client)} app={await currentCustomerApp()} />
      <p className={styles.links}>
        <a href="/account/password">Change password</a>
        <span>{ALSO_WORKS[await currentCustomerApp()]}</span>
      </p>
      <form action={signOutCustomer}>
        <Button type="submit" fullWidth>
          Sign out
        </Button>
      </form>
    </AuthCard>
  );
}

interface RewardProgram {
  is_active: boolean;
  points_per_dollar: number;
  reward_points: number;
  reward_value_cents: number;
  balance: number;
  expires_at: string | null;
  activity: Array<{ kind: string; points: number; created_at: string; order_ref: string | null }>;
}

/** One programme for the Kitchen and the Store (ADR-135); null while it is off and they have none. */
async function myRewards(client: Awaited<ReturnType<typeof requireCustomer>>["client"]): Promise<RewardProgram | null> {
  const { data } = await client.rpc("my_rewards");
  const program = (data as { program?: RewardProgram | null } | null)?.program ?? null;
  return program && (program.is_active || program.balance > 0) ? program : null;
}

const POINTS_KIND: Record<string, string> = {
  earn: "Earned",
  redeem: "Used",
  return: "Returned",
  reverse: "Refund",
  adjust: "Adjusted",
  expire: "Expired",
};

/**
 * Points (ADR-079, ADR-135): one balance for the Kitchen and the Store, the balance, what it is worth, when it lapses (12 months after
 * the last order that earned or used points) and the latest changes.
 */
function YourPoints({ program: p }: { program: RewardProgram | null }) {
  if (!p) return null;
  const date = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
  const longDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  return (
    <section className={styles.points} aria-labelledby="your-points">
      <h2 id="your-points">Your points</h2>
      {(() => {
        const toGo = Math.max(0, p.reward_points - p.balance);
        return (
          <div className={styles.pointsCard}>
            <p className={styles.pointsBalance}>
              <strong>{p.balance}</strong> points
            </p>
            <p className={styles.pointsNote}>
              {p.is_active
                ? toGo === 0
                  ? `Use ${p.reward_points} points for ${money.format(p.reward_value_cents / 100)} off at checkout.`
                  : `${toGo} more for ${money.format(p.reward_value_cents / 100)} off. You earn ${p.points_per_dollar} ${p.points_per_dollar === 1 ? "point" : "points"} per $1 when you pick up.`
                : "Rewards are paused; your points are kept."}
              {p.expires_at
                ? ` Points last until ${longDate.format(new Date(p.expires_at))} unless you order again.`
                : ""}
            </p>
            {p.activity.length > 0 ? (
              <ul className={styles.pointsList}>
                {p.activity.slice(0, 5).map((a, i) => (
                  <li key={i}>
                    <span>
                      {POINTS_KIND[a.kind] ?? a.kind}
                      <small>
                        {date.format(new Date(a.created_at))}
                        {a.order_ref ? ` · ${a.order_ref}` : ""}
                      </small>
                    </span>
                    <span data-sign={a.points > 0 ? "plus" : "minus"}>
                      {a.points > 0 ? "+" : "−"}
                      {Math.abs(a.points)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })()}
    </section>
  );
}

interface OrderSummary {
  order_ref: string;
  display_number: string;
  status: string;
  placed_at: string;
  total_cents: number;
  summary: string | null;
}

async function recentOrders(client: Awaited<ReturnType<typeof requireCustomer>>["client"]): Promise<OrderSummary[]> {
  const { data } = await client.rpc("my_orders", { p_limit: 5 });
  return (data as OrderSummary[] | null) ?? [];
}

const ORDER_STATUS: Record<string, string> = {
  placed: "Placed",
  scheduled: "Scheduled",
  awaiting_payment: "Awaiting payment",
  in_progress: "Being prepared",
  ready: "Ready for pickup",
  completed: "Picked up",
  cancelled: "Cancelled",
};

/** FR-C-48: the latest orders, each linking to its tracking page on the Kitchen site. */
function RecentOrders({
  orders,
  app,
}: {
  orders: OrderSummary[];
  app: Awaited<ReturnType<typeof currentCustomerApp>>;
}) {
  const date = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  return (
    <section className={styles.orders} aria-labelledby="recent-orders">
      <h2 id="recent-orders">Recent orders</h2>
      {orders.length === 0 ? (
        <p className={styles.ordersEmpty}>
          No orders yet.{" "}
          {app === "store" ? <a href="/">Shop groceries</a> : <a href={getAppUrl("kitchen")}>Order from the Kitchen</a>}
        </p>
      ) : (
        <ul>
          {orders.map((o) => (
            <li key={o.order_ref}>
              <a href={getAppUrl("landing", `/orders/${encodeURIComponent(o.order_ref)}`)}>
                <span>
                  <strong>Order {o.display_number}</strong>
                  <small>
                    {date.format(new Date(o.placed_at))} · {o.summary}
                  </small>
                </span>
                <span className={styles.orderMeta}>
                  {money.format(o.total_cents / 100)}
                  <small data-status={o.status}>{ORDER_STATUS[o.status] ?? o.status}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export async function CustomerPasswordPage() {
  await requireCustomer();
  return (
    <AuthCard site={await siteLabel()} title="Choose a new password">
      <NewPasswordForm />
    </AuthCard>
  );
}

/**
 * Landing page of an email link. The token is used only when the person presses
 * the button (POST), so mail scanners that open links cannot spend it.
 */
export async function CustomerConfirmPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const tokenHash = first(params.token_hash) ?? "";
  const type = first(params.type) ?? "";
  const label = type === "recovery" ? "Continue to choose a new password" : "Continue";
  return (
    <AuthCard site={await siteLabel()} title={type === "recovery" ? "Reset your password" : "Confirm your email"}>
      <form action={confirmEmailLink} className={styles.form}>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <Button type="submit" variant="primary" fullWidth>
          {label}
        </Button>
      </form>
    </AuthCard>
  );
}
