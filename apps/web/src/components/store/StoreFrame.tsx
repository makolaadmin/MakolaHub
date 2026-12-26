import type { ReactNode } from "react";
import { MarketFooter, MarketHeader } from "@/app/landing/_components/MarketChrome";
import { LocationMapProvider } from "@/components/location/LocationMap";
import { OrderingNotice } from "@/components/storefront/OrderingNotice";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { StoreCartProvider } from "./StoreCart";
import styles from "./store.module.css";

/**
 * The Store's frame: the marketplace's own header and footer (ADR-104, amending
 * ADR-101), so going from the marketplace to the Store keeps the same header, and
 * its logo and links lead back to the marketplace. The Store's own navigation
 * (categories, its search page) will come back inside the pages as the Store grows.
 * `main={false}` is for pages that bring their own <main> (the account pages).
 */
export async function StoreFrame({ children, main = true }: { children: ReactNode; main?: boolean }) {
  const shop = await getShop();
  return (
    <StoreCartProvider>
      <LocationMapProvider shop={shop} schedule={shopSchedule(shop, "store")}>
        <MarketHeader away division="store" />
        <OrderingNotice division="store" />
        {main ? (
          <main className={styles.main} id="main">
            {children}
          </main>
        ) : (
          <div className={styles.main}>{children}</div>
        )}
        <MarketFooter away division="store" />
      </LocationMapProvider>
    </StoreCartProvider>
  );
}
