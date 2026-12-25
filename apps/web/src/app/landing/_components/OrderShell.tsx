import type { ReactNode } from "react";
import { SignInProvider } from "@/components/customer-auth/SignIn";
import { LocationMapProvider } from "@/components/location/LocationMap";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { turnstileSiteKey } from "@/lib/security/turnstile";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { MarketHeader } from "./MarketChrome";
import styles from "./order-shell.module.css";

/**
 * The frame of the checkout, order and tracking pages (ADR-057, ADR-083, ADR-122): the
 * marketplace's own header, the same as on the landing page, the Store and the Kitchen
 * (owner, 2026-12-24), over a grey canvas, and no division sidebar, because the order can
 * hold dishes and groceries together. `next` is where signing in from the page comes back to.
 */
export async function OrderShell({
  next = "/",
  children,
}: {
  /** Where signing in comes back to. */ next?: string;
  children: ReactNode;
}) {
  const shop = await getShop();
  return (
    <LocationMapProvider shop={shop} schedule={shopSchedule(shop)}>
      <div className={styles.shell}>
        {/* `away`: the header's #links lead to the landing page, not to this page. */}
        <MarketHeader away next={next} />
        <SignInProvider google={googleSignInEnabled()} turnstileSiteKey={turnstileSiteKey()} marketUrl="/">
          <div className={styles.body}>{children}</div>
        </SignInProvider>
      </div>
    </LocationMapProvider>
  );
}
