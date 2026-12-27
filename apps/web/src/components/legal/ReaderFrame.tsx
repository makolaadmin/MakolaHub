import { ArrowLeft, MapPin, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { business } from "@/app/landing/content";
import { LocationMapProvider, MapLink } from "@/components/location/LocationMap";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { LogoMark } from "@/components/brand/LogoMark";
import styles from "./legal.module.css";

const PAGES = [
  { key: "faq", label: "FAQ", full: "FAQ" },
  { key: "terms", label: "Terms", full: "Terms of service" },
  { key: "privacy", label: "Privacy", full: "Privacy notice" },
] as const;

/**
 * The frame of /faq, /terms and /privacy: the brand bar with a switch between the
 * three, the reader, and a slim footer. It fills the window exactly, so the footer is
 * always in view and the page itself never scrolls (UI_UX §2.10).
 */
export async function ReaderFrame({
  current,
  children,
}: {
  current: (typeof PAGES)[number]["key"];
  children: ReactNode;
}) {
  const shop = await getShop();
  return (
    <LocationMapProvider shop={shop} schedule={shopSchedule(shop)}>
      <div className={styles.frame}>
        <header className={styles.bar}>
          <a className={styles.brand} href="/">
            <LogoMark className={styles.mark} />
            <span className={styles.brandName}>{business.name}</span>
          </a>
          <nav className={styles.switch} aria-label="Help and legal">
            {PAGES.map((page) => (
              <a key={page.key} href={`/${page.key}`} aria-current={page.key === current ? "page" : undefined}>
                {page.label}
              </a>
            ))}
          </nav>
          <a className={styles.back} href="/">
            <ArrowLeft aria-hidden="true" />
            <span>Back to the market</span>
          </a>
        </header>
        <main className={styles.main}>{children}</main>
        <footer className={styles.footer}>
          <span>
            &copy; {new Date().getFullYear()} {business.name}
          </span>
          <span className={styles.footerContact}>
            <MapLink className={styles.footerPlace}>
              <MapPin aria-hidden="true" />
              {shop.addressLines.join(", ")}
            </MapLink>
            {shop.phone ? (
              <a href={shop.phone.href}>
                <Phone aria-hidden="true" />
                {shop.phone.display}
              </a>
            ) : null}
          </span>
          <span className={styles.footerLinks}>
            {PAGES.map((page) => (
              <a key={page.key} href={`/${page.key}`}>
                {page.full}
              </a>
            ))}
          </span>
        </footer>
      </div>
    </LocationMapProvider>
  );
}
