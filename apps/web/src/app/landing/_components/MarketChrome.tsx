import { getAppUrl, type DivisionCode } from "@makola/config";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { turnstileSiteKey } from "@/lib/security/turnstile";
import { MapLink } from "@/components/location/LocationMap";
import { CartButton } from "@/components/storefront/CartButton";
import { localNow, openStatus } from "@/lib/shop/hours";
import { shopHours, shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { LogoMark } from "@/components/brand/LogoMark";
import { resolveLinks } from "@/lib/landing/landing";
import { getLanding, landingPlaces } from "@/lib/landing/landing-server";
import { browseMenu, business, footer, pickupNote } from "../content";
import { CurrentYear } from "./CurrentYear";
import { SearchForm } from "./HeaderControls";
import { AccountMenu, BrowseMenu } from "./HeaderMenus";
import { PhoneIcon, PinIcon } from "./icons";
import { MainNav } from "./MainNav";
import { OpenStatus } from "./OpenStatus";
import { StickyHeader } from "./StickyHeader";
import styles from "../landing.module.css";

/**
 * The marketplace's header and footer (ADR-104). The landing page, the Store
 * and the Kitchen show the same ones, so the brand, the search and the menus never
 * change on the way from one to the other. On the landing page (`away` false) every link is
 * written as before; anywhere else the marketplace's own links (the logo, Home,
 * the #anchors, the legal pages) go back to the landing page. The words under the name, the
 * links and the footer's lines are set in Admin → Landing page (ADR-149), here for every site.
 * The address opens the map window (ADR-106), so every frame sits inside a
 * <LocationMapProvider>: MapLink throws without one.
 */
function marketLink(href: string, away: boolean): string {
  if (!away) return href;
  if (href === "#" || href === "/") return getAppUrl("landing");
  if (href.startsWith("#")) return `${getAppUrl("landing")}${href}`;
  if (href.startsWith("/")) return getAppUrl("landing", href);
  return href;
}

function Logo({ away, tagline }: { away: boolean; tagline: string | null }) {
  // No aria-label: the visible name is the accessible name (WCAG 2.5.3).
  return (
    <a className={styles.logo} href={marketLink("#", away)}>
      <LogoMark className={styles.logoMark} />
      <span className={styles.logoName}>
        {business.name}
        {tagline ? <small>{tagline}</small> : null}
      </span>
    </a>
  );
}

const appUrl = (href: string | { app: "kitchen" | "store" }, away: boolean) =>
  typeof href === "string" ? marketLink(href, away) : getAppUrl(href.app);

/** `division` on its own site: the hours are that division's; on the main site, both. */
interface ChromeProps {
  away?: boolean;
  division?: DivisionCode;
  /** Where signing in from the header comes back to (the order pages, ADR-122). */
  next?: string;
}

export async function MarketHeader({ away = false, division, next }: ChromeProps) {
  const [shop, landing] = await Promise.all([getShop(), getLanding()]);
  const { header, layout } = landing.sections;
  const schedule = shopSchedule(shop, division);
  const status = openStatus(schedule, localNow(new Date(), schedule.timeZone));
  const restaurantUrl = getAppUrl("kitchen");
  // "Trending" is the Market favorites, so it goes with them.
  const listed = browseMenu.items.filter((item) => item.icon !== "trending" || !layout.off.includes("favorites"));
  const browseItems = listed.map((item) => ({
    label: item.label,
    icon: item.icon,
    href: appUrl(item.href, away),
  }));
  const links = resolveLinks(header.links, landing, landingPlaces(), away);

  return (
    <>
      <div className={styles.topline}>
        <div className={`${styles.wide} ${styles.toplineInner}`}>
          {shop.phone ? (
            <a href={shop.phone.href}>
              <PhoneIcon />
              <span>
                Call us <span className={styles.toplineNumber}>{shop.phone.display}</span>
              </span>
            </a>
          ) : (
            <span />
          )}
          <OpenStatus initial={status} schedule={schedule} />
        </div>
      </div>

      <StickyHeader>
        <header className={styles.header}>
          <div className={styles.headRow}>
            <div className={`${styles.wide} ${styles.head}`}>
              <Logo away={away} tagline={header.tagline} />
              <SearchForm menuUrl={restaurantUrl} />
              <div className={styles.headActions}>
                <AccountMenu
                  google={googleSignInEnabled()}
                  turnstileSiteKey={turnstileSiteKey()}
                  marketUrl={marketLink("/", away)}
                  next={next}
                />
                <CartButton className={styles.cart} rich />
              </div>
            </div>
          </div>
          <div className={styles.navRow}>
            <div className={`${styles.wide} ${styles.navInner}`}>
              <BrowseMenu label={browseMenu.label} items={browseItems} />
              <MainNav links={links} />
              <MapLink className={styles.pickup}>
                <PinIcon />
                <span>
                  <strong>{pickupNote.lead}</strong> · {shop.addressLines[0]}
                </span>
              </MapLink>
            </div>
          </div>
        </header>
      </StickyHeader>
    </>
  );
}

export async function MarketFooter({ away = false, division }: ChromeProps) {
  const [shop, landing] = await Promise.all([getShop(), getLanding()]);
  const { header, footer: own } = landing.sections;
  const links = resolveLinks(own.links, landing, landingPlaces(), away);
  return (
    <footer className={styles.footer} id="footer">
      <div className={styles.container}>
        <div className={styles.footerMain} id="visit" data-reveal="up">
          <div className={styles.footerBrand}>
            <Logo away={away} tagline={header.tagline} />
            {own.line ? <p>{own.line}</p> : null}
          </div>
          <div className={styles.footerCol}>
            <h3>{footer.visitTitle}</h3>
            <ul className={styles.footerList}>
              <li>
                <MapLink>
                  <PinIcon />
                  <span>
                    {shop.addressLines[0]}
                    <br />
                    {shop.addressLines[1]}
                  </span>
                </MapLink>
              </li>
              {shop.phone ? (
                <li>
                  <a href={shop.phone.href}>
                    <PhoneIcon />
                    <span>{shop.phone.display}</span>
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
          <div className={styles.footerCol}>
            <h3>{footer.hoursTitle}</h3>
            {shopHours(shop, division).map((group) => (
              <dl key={group.name} className={styles.hours} aria-label={group.name ?? undefined}>
                {group.rows.map((row) => (
                  <div key={row.days}>
                    <dt>
                      {group.name ? `${group.name}, ` : null}
                      {row.days}
                    </dt>
                    <dd>{row.hours}</dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
          {links.length > 0 ? (
            <div className={styles.footerCol}>
              <h3>{footer.exploreTitle}</h3>
              <div className={styles.footerLinks}>
                {links.map((link, i) => (
                  <a key={`${i}-${link.href}`} href={link.href}>
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className={styles.copyright}>
          <span>
            &copy; <CurrentYear initial={new Date().getFullYear()} /> {business.name}
          </span>
          <span className={styles.legal}>
            <a href={marketLink("/faq", away)}>FAQ</a>
            <a href={marketLink("/privacy", away)}>Privacy notice</a>
            <a href={marketLink("/terms", away)}>Terms of service</a>
          </span>
          {own.closing ? <span>{own.closing}</span> : null}
        </div>
      </div>
    </footer>
  );
}
