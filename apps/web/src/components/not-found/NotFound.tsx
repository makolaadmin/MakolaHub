import "@makola/ui/tokens/not-found.css";
import { APPS, getAppUrl, type AppId } from "@makola/config";
import { LogoMark } from "@/components/brand/LogoMark";
import styles from "./not-found.module.css";

const HOME: Record<AppId, { label: string; heading: string }> = {
  landing: { label: "Back to home", heading: "We couldn't find that page." },
  kitchen: { label: "Back to the menu", heading: "That's not on the menu." },
  store: { label: "Back to the store", heading: "That's not on our shelves." },
  admin: { label: "Back to Admin", heading: "We couldn't find that page." },
  pos: { label: "Back to the register", heading: "We couldn't find that page." },
};

/**
 * The 404 page for every host (UI_UX §6.3). `app` is the host's app, or null when
 * it could not be resolved. Staff hosts link only back to their own app;
 * public and customer hosts also offer the other customer sites.
 */
export function NotFound({ app }: { app: AppId | null }) {
  const home = app ? HOME[app] : HOME.landing;
  const staff = app ? APPS[app].audience === "staff" : false;
  const others: { href: string; label: string }[] = [];
  if (!staff) {
    if (app !== "kitchen") others.push({ href: getAppUrl("kitchen"), label: "Order from the Kitchen" });
    if (app !== "landing" && app !== null) others.push({ href: getAppUrl("landing"), label: "Makola Marketplace" });
  }

  return (
    <main className={`theme-not-found ${styles.page}`}>
      <a className={styles.brand} href="/">
        <LogoMark className={styles.mark} />
        {app ? APPS[app].label : "Makola Marketplace"}
      </a>

      <div className={styles.center}>
        <p className={styles.code} aria-hidden="true">
          4<span className={styles.plate} />4
        </p>
        <h1 className={styles.title}>{home.heading}</h1>
        <p className={styles.body}>The link may be out of date, or the page may have moved.</p>
        <div className={styles.actions}>
          <a className={styles.primary} href="/">
            {home.label}
          </a>
          {others.map((o) => (
            <a key={o.href} className={styles.secondary} href={o.href}>
              {o.label}
            </a>
          ))}
        </div>
      </div>

      <p className={styles.foot}>Error 404 · Page not found</p>
    </main>
  );
}
