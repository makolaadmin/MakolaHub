"use client";

import { useEffect, useRef } from "react";

/**
 * The Cloudflare Turnstile widget (ADR-077). Renders nothing without a site key, so
 * the forms work unchanged while Turnstile is off. With a key, it loads Cloudflare's
 * script once (allowed by the CSP's 'strict-dynamic' and frame-src on customer hosts)
 * and puts the token in the form as `cf-turnstile-response`, which the server checks.
 *
 * A token works once. Pass the form's action state as `resetKey`: when the server
 * answers (for example with a wrong password) the widget fetches a new token, so the
 * next attempt is not refused as a repeat.
 */

interface TurnstileApi {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
  reset(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error("turnstile: script failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export function Turnstile({
  siteKey,
  action,
  resetKey,
}: {
  siteKey: string | null;
  action: string;
  resetKey?: unknown;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const firstKey = useRef(resetKey);
  useEffect(() => {
    if (resetKey === firstKey.current) return;
    firstKey.current = resetKey;
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, [resetKey]);
  useEffect(() => {
    if (!siteKey || !box.current) return;
    let widget: string | null = null;
    let cancelled = false;
    const element = box.current;
    loadScript()
      .then(() => {
        if (cancelled || !window.turnstile) return;
        widget = window.turnstile.render(element, {
          sitekey: siteKey,
          action,
          // The widget adds the hidden input itself; "flexible" fits the form's width.
          size: "flexible",
          appearance: "interaction-only",
        });
        widgetId.current = widget;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      widgetId.current = null;
      if (widget && window.turnstile) window.turnstile.remove(widget);
    };
  }, [siteKey, action]);
  if (!siteKey) return null;
  return <div ref={box} />;
}
