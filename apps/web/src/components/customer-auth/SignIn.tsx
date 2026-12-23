"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@makola/ui";
import { ForgotPasswordForm, SignInForm, SignUpForm } from "./forms";
import { GoogleButtonView } from "./GoogleButtonView";
import styles from "./customer.module.css";

/** What `/api/me` says (SECURITY §7.2): the signed-in state, never a token. */
export interface CustomerMe {
  signedIn: boolean;
  displayName?: string | null;
  email?: string | null;
}

/** What the dialog shows. Each also has a page of its own, for links from emails and without scripts. */
export type AuthView = "sign-in" | "sign-up" | "reset";

const VIEWS: Record<AuthView, { title: string; href: string }> = {
  "sign-in": { title: "Sign in", href: "/sign-in" },
  "sign-up": { title: "Create your account", href: "/sign-up" },
  reset: { title: "Reset your password", href: "/forgot-password" },
};

/** A plain click, not one that asks for a new tab or window. */
function isPlainClick(event: React.MouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0);
}

interface SignInContext {
  /** null until `/api/me` answers. */
  me: CustomerMe | null;
  /** Opens the dialog; a successful sign-in goes to `next`. */
  open: (next: string, view?: AuthView) => void;
  /** The answer of `/api/me`, for a click that comes before it; null if it could not be had. */
  whenKnown: () => Promise<CustomerMe | null>;
}

const Context = createContext<SignInContext | null>(null);

/**
 * Sign in, create an account and reset a password as one modal over the dimmed page
 * (owner request, 2026-12-21; Kitchen and the other two 2026-12-22), shared by the main
 * site and Kitchen. Its links change what it shows, never the page. Pages stay cacheable: the signed-in
 * state comes from `/api/me` once the page has loaded. One dialog per page.
 */
export function SignInProvider({
  google,
  turnstileSiteKey,
  marketUrl,
  children,
}: {
  /** Turnstile's public site key when it is on, else null (ADR-081); read on the server. */
  turnstileSiteKey: string | null;
  /** Whether the server has Google sign-in on (ADR-055); the page reads it on the server. */
  google: boolean;
  /** The main site (with its closing slash), which holds the terms and the privacy notice. */
  marketUrl: string;
  children: ReactNode;
}) {
  const [me, setMe] = useState<CustomerMe | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [view, setView] = useState<AuthView>("sign-in");
  const body = useRef<HTMLDivElement>(null);
  const answer = useRef<Promise<CustomerMe | null>>(Promise.resolve(null));

  useEffect(() => {
    let cancelled = false;
    answer.current = fetch("/api/me", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<CustomerMe>) : null))
      .catch(() => null);
    void answer.current.then((data) => {
      if (!cancelled && data) setMe(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const open = useCallback((path: string, to: AuthView = "sign-in") => {
    setView(to);
    setNext(path);
  }, []);

  const whenKnown = useCallback(() => answer.current, []);

  // The link pressed is gone from the new view, so its first field takes the focus.
  const switched = useRef(false);
  useEffect(() => {
    if (switched.current) body.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    switched.current = false;
  }, [view]);

  const viewLink = (to: AuthView, label: string) => (
    <a
      href={VIEWS[to].href}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        switched.current = true;
        setView(to);
      }}
    >
      {label}
    </a>
  );
  // The robot check loads only while the dialog is open, not on every page view.
  const robotCheck = next === null ? null : turnstileSiteKey;

  return (
    <Context.Provider value={{ me, open, whenKnown }}>
      {children}
      <Dialog
        open={next !== null}
        onClose={() => setNext(null)}
        size="sm"
        title={VIEWS[view].title}
        dismissOnBackdrop={false}
      >
        {/* Keyed by the destination, so reopening starts a clean form. */}
        <div key={next ?? ""} ref={body} className={styles.dialogBody}>
          {google && view !== "reset" ? <GoogleButtonView next={next} /> : null}
          {view === "sign-in" ? (
            <>
              <SignInForm next={next} turnstileSiteKey={robotCheck} />
              <p className={styles.links}>
                {viewLink("reset", "Forgot your password?")}
                <span>New here? {viewLink("sign-up", "Create an account")}</span>
              </p>
            </>
          ) : view === "sign-up" ? (
            <>
              <SignUpForm turnstileSiteKey={robotCheck} />
              <p className={styles.agree}>
                By creating an account you agree to our <a href={`${marketUrl}terms`}>terms</a> and{" "}
                <a href={`${marketUrl}privacy`}>privacy notice</a>.
              </p>
              <p className={styles.links}>
                <span>Already have an account? {viewLink("sign-in", "Sign in")}</span>
              </p>
            </>
          ) : (
            <>
              <ForgotPasswordForm turnstileSiteKey={robotCheck} />
              <p className={styles.links}>{viewLink("sign-in", "Back to sign-in")}</p>
            </>
          )}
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
 * opens the dialog only for a signed-out customer (an Account link), waiting a moment for
 * the answer if the click comes first, so nobody is sent to the sign-in page meanwhile;
 * otherwise it always does (a "Sign in" link). `view` opens it on another form.
 */
export function SignInLink({
  href,
  next,
  signedOutOnly = false,
  view = "sign-in",
  ...props
}: Omit<React.ComponentProps<"a">, "href"> & {
  href: string;
  next: string;
  signedOutOnly?: boolean;
  view?: AuthView;
}) {
  const { me, open, whenKnown } = useSignIn();
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        props.onClick?.(event);
        if (event.defaultPrevented) return;
        if (!isPlainClick(event)) return;
        if (signedOutOnly && me?.signedIn) return;
        event.preventDefault();
        if (signedOutOnly && !me) {
          void whenKnown().then((known) => {
            if (known?.signedIn === false) open(next, view);
            else window.location.assign(href);
          });
          return;
        }
        open(next, view);
      }}
    />
  );
}
