import type { ReactNode } from "react";
import { MarketFooter, MarketHeader } from "@/app/landing/_components/MarketChrome";
import { LocationMapProvider } from "@/components/location/LocationMap";
import { OrderingNotice } from "@/components/storefront/OrderingNotice";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import styles from "./kitchen.module.css";

/**
 * The Kitchen's frame: the marketplace's own header, cart and footer, as on the Store
 * (ADR-104, ADR-105). The Kitchen's navigation, its dish categories, is inside the menu.
 * `account` is for the pages that bring their own <main> (sign-in, account).
 */
export async function KitchenFrame({ children, account = false }: { children: ReactNode; account?: boolean }) {
  const shop = await getShop();
  return (
    <LocationMapProvider shop={shop} schedule={shopSchedule(shop, "kitchen")}>
      <MarketHeader away division="kitchen" />
      <OrderingNotice division="kitchen" />
      {account ? (
        <div className={styles.account}>{children}</div>
      ) : (
        <main className={styles.site} id="main">
          {children}
        </main>
      )}
      <MarketFooter away division="kitchen" />
    </LocationMapProvider>
  );
}
