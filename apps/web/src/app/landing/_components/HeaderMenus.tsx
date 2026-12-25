"use client";

import { ChefHat, House, ShoppingBasket, TrendingUp, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon, MenuIcon, UserIcon } from "./icons";
import { signOutCustomer } from "@/lib/auth/customer-actions";
import { SignInLink, SignInProvider, useSignIn, type CustomerMe } from "@/components/customer-auth/SignIn";
import type { BrowseIcon } from "../content";
import styles from "../landing.module.css";

/**
 * A button that opens a panel under it (a disclosure, not an ARIA menu: the panel
 * holds ordinary links). Closes on Escape (focus returns to the button), on a
 * click outside, and when focus leaves it.
 */
function Dropdown({
  className,
  panelClassName,
  trigger,
  triggerClassName,
  triggerLabel,
  children,
}: {
  className?: string;
  panelClassName?: string;
  trigger: ReactNode;
  triggerClassName?: string;
  triggerLabel?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className={`${styles.dropdown} ${className ?? ""}`}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={triggerLabel}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      <div id={panelId} className={`${styles.panel} ${panelClassName ?? ""}`} hidden={!open}>
        {children}
      </div>
    </div>
  );
}

const BROWSE_ICONS: Record<BrowseIcon, LucideIcon> = {
  home: House,
  store: ShoppingBasket,
  kitchen: ChefHat,
  trending: TrendingUp,
};

export interface BrowseItem {
  label: string;
  icon: BrowseIcon;
  href: string;
}

/** The Browse button: a short list of where to go (Store, Kitchen, Trending). */
export function BrowseMenu({ label, items }: { label: string; items: BrowseItem[] }) {
  return (
    <Dropdown
      className={styles.categoryMenu}
      triggerClassName={styles.categoryTrigger}
      panelClassName={styles.browsePanel}
      trigger={
        <>
          <MenuIcon />
          <span>{label}</span>
          <ChevronDownIcon />
        </>
      }
    >
      <ul className={styles.browseList}>
        {items.map((item) => {
          const Icon = BROWSE_ICONS[item.icon];
          return (
            <li key={item.label}>
              <a href={item.href}>
                <Icon aria-hidden="true" />
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </Dropdown>
  );
}

/** The first name to greet, from the profile name or else the email address. */
function firstName(me: CustomerMe): string {
  const name = me.displayName?.trim().split(/\s+/)[0];
  return name || me.email?.split("@")[0] || "there";
}

/**
 * The account entry (ADR-051). The page itself is cached and never reads the
 * session; the signed-in state comes from `/api/me` once the page has loaded
 * (SECURITY §7.2). Signed out, it offers sign-in and a new account, both in the
 * modal, and nothing that needs an account; signed in, it greets the customer and offers their account and sign-out.
 */
export function AccountMenu({
  google,
  turnstileSiteKey,
  marketUrl = "/",
  next,
}: {
  google: boolean;
  turnstileSiteKey: string | null;
  /** The marketplace, where the terms and the privacy notice are. */
  marketUrl?: string;
  /** Where signing in comes back to (the checkout's own address on the checkout). */
  next?: string;
}) {
  return (
    <SignInProvider google={google} turnstileSiteKey={turnstileSiteKey} marketUrl={marketUrl}>
      <AccountDropdown next={next} />
    </SignInProvider>
  );
}

/** The account menu alone, for a page with its own SignInProvider. `next` is where signing in comes back to. */
export function AccountDropdown({ next = "/" }: { next?: string }) {
  const { me } = useSignIn();
  const signedIn = me?.signedIn === true;
  const name = signedIn ? firstName(me) : null;
  return (
    <>
      <Dropdown
        className={styles.accountMenu}
        triggerClassName={styles.accountTrigger}
        panelClassName={styles.accountPanel}
        // WCAG 2.5.3: the name starts with the words on the button.
        triggerLabel={signedIn ? `Hi, ${name}, Account` : "Sign in, Account"}
        trigger={
          <>
            <span className={styles.accountIcon} data-signed-in={signedIn ? "" : undefined}>
              {signedIn ? name!.charAt(0).toUpperCase() : <UserIcon />}
            </span>
            <span className={styles.accountText} aria-hidden="true">
              <small>{signedIn ? `Hi, ${name}` : "Sign in"}</small> Account
            </span>
            <ChevronDownIcon />
          </>
        }
      >
        {signedIn ? (
          <>
            <p className={styles.accountTitle}>Hi, {name}</p>
            <p className={styles.accountBody}>{me.email ?? "You are signed in."}</p>
            <div className={styles.accountActions}>
              <a className={styles.accountPrimary} href="/account">
                My account
              </a>
              <form action={signOutCustomer}>
                <button type="submit" className={styles.accountSecondary}>
                  Sign out
                </button>
              </form>
            </div>
          </>
        ) : (
          <>
            <p className={styles.accountTitle}>Welcome to Makola</p>
            <p className={styles.accountBody}>One account for every Makola site.</p>
            <div className={styles.accountActions}>
              <SignInLink
                className={styles.accountPrimary}
                href={`/sign-in?next=${encodeURIComponent(next)}`}
                next={next}
              >
                Sign in
              </SignInLink>
              <SignInLink className={styles.accountSecondary} href="/sign-up" next={next} view="sign-up">
                Create account
              </SignInLink>
            </div>
          </>
        )}
      </Dropdown>
    </>
  );
}
