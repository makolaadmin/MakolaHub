import type { ReactNode } from "react";
import { CartButton } from "@/components/storefront/CartButton";
import { SignInProvider } from "@/components/customer-auth/SignIn";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { turnstileSiteKey } from "@/lib/security/turnstile";
import { business } from "../content";
import { AccountDropdown } from "./HeaderMenus";
import styles from "./order-shell.module.css";

/**
 * The neutral Makola frame of the checkout, order and tracking pages (ADR-057, ADR-083):
 * the brand, the account and the cart in one slim bar, and no division sidebar, because
 * the order can hold dishes and groceries together.
 */
export function OrderShell({
  next = "/",
  children,
}: {
  /** Where signing in comes back to. */ next?: string;
  children: ReactNode;
}) {
  return (
    <SignInProvider google={googleSignInEnabled()} turnstileSiteKey={turnstileSiteKey()} marketUrl="/">
      <div className={styles.shell}>
        <header className={styles.bar}>
          <div className={styles.inner}>
            <a className={styles.brand} href="/">
              <span className={styles.mark} aria-hidden="true">
                M
              </span>
              {business.name}
            </a>
            <div className={styles.actions}>
              <AccountDropdown next={next} />
              <CartButton rich />
            </div>
          </div>
        </header>
        {children}
      </div>
    </SignInProvider>
  );
}
