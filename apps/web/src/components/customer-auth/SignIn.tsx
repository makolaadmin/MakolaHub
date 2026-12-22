"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Dialog } from "@makola/ui";
import { SignInForm } from "./forms";
import { GoogleButtonView } from "./GoogleButtonView";
import styles from "./customer.module.css";

/** What `/api/me` says (SECURITY §7.2): the signed-in state, never a token. */
export interface CustomerMe {
  signedIn: boolean;
  displayName?: string | null;
  email?: string | null;
}

interface SignInContext {
  /** null until `/api/me` answers. */
  me: CustomerMe | null;
  /** Opens the sign-in dialog; a successful sign-in goes to `next`. */
  open: (next: string) => void;
}

const Context = createContext<SignInContext | null>(null);

/**
 * Sign in as a modal over the dimmed page (owner request, 2026-12-21; Kitchen
 * 2026-12-22), shared by the main site and Kitchen. Pages stay cacheable: the signed-in
 * state comes from `/api/me` once the page has loaded. One dialog per page.
 */
export function SignInProvider({
  staffSignInUrl,
  google,
  children,
}: {
  staffSignInUrl: string;
  /** Whether the server has Google sign-in on (ADR-055); the page reads it on the server. */
  google: boolean;
  children: ReactNode;
}) {
  const [me, setMe] = useState<CustomerMe | null>(null);
  const [next, setNext] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<CustomerMe>) : null))
      .then((data) => {
        if (!cancelled && data) setMe(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const open = useCallback((path: string) => setNext(path), []);

  return (
    <Context.Provider value={{ me, open }}>
      {children}
      <Dialog open={next !== null} onClose={() => setNext(null)} size="sm" title="Sign in" dismissOnBackdrop={false}>
        <div className={styles.dialogBody}>
          {google ? <GoogleButtonView next={next} /> : null}
          {/* Keyed by the destination, so reopening starts a clean form. */}
          <SignInForm key={next ?? ""} next={next} />
          <p className={styles.links}>
            <a href="/forgot-password">Forgot your password?</a>
            <span>
              New here? <a href="/sign-up">Create an account</a>
            </span>
            <span>
              Makola staff? <a href={staffSignInUrl}>Staff sign-in</a>
            </span>
          </p>
        </div>
      </Dialog>
    </Context.Provider>
  );
}

export function useSignIn(): SignInContext {
  const value = useContext(Context);
  if (!value) throw new Error("useSignIn needs a SignInProvider");
  return value;
}

/**
 * A link that opens the sign-in dialog instead of a page. It keeps its real href, so it
 * works before hydration, in a new tab and with a modifier key. With `signedOutOnly` it
 * opens the dialog only once the customer is known to be signed out (an Account link);
 * otherwise it always does (a "Sign in" link).
 */
export function SignInLink({
  href,
  next,
  signedOutOnly = false,
  ...props
}: Omit<React.ComponentProps<"a">, "href"> & { href: string; next: string; signedOutOnly?: boolean }) {
  const { me, open } = useSignIn();
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        props.onClick?.(event);
        if (event.defaultPrevented) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        if (signedOutOnly && me?.signedIn !== false) return;
        event.preventDefault();
        open(next);
      }}
    />
  );
}
