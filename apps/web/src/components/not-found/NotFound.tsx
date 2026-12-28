import "@makola/ui/tokens/not-found.css";
import type { AppId } from "@makola/config";
import styles from "./not-found.module.css";

const HOME: Record<AppId, string> = {
  landing: "Back to home",
  kitchen: "Back to the menu",
  store: "Back to the store",
  admin: "Back to Admin",
  pos: "Back to the register",
};

/**
 * The 404 page for every host (UI_UX §6.3): an empty calabash, one line and the way back to
 * the host's own home. `app` is the host's app, or null when it could not be resolved.
 */
export function NotFound({ app }: { app: AppId | null }) {
  return (
    <main className={`theme-not-found ${styles.empty}`}>
      {/* A plain image, as nothing else is sure to load here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/media/brand/calabash.webp" alt="" width={549} height={384} />
      <h1>Nothing in here</h1>
      <a href="/">{HOME[app ?? "landing"]}</a>
    </main>
  );
}
