import type { ReactNode } from "react";
import { getAppUrl } from "@makola/config";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { loadKitchenMenu, menuCategories } from "./KitchenMenu";
import { KitchenFrame } from "./KitchenFrame";
import type { KitchenSelection } from "./KitchenSidebar";

/** Server side of the Kitchen frame: the sidebar's categories and the shortcut links. */
export async function KitchenShell({
  selected,
  children,
  panel,
  aside,
}: {
  selected: KitchenSelection;
  children: ReactNode;
  panel?: "storefront" | "register";
  /** false leaves the Order Cart column out (order pages, like checkout). */
  aside?: false;
}) {
  return (
    <KitchenFrame {...await kitchenFrameProps()} selected={selected} panel={panel} aside={aside}>
      {children}
    </KitchenFrame>
  );
}

/** The frame's data, for client pages that render KitchenFrame themselves (checkout). */
export async function kitchenFrameProps() {
  const { items, categories } = await loadKitchenMenu();
  return {
    categories: menuCategories(items, categories),
    links: {
      marketplace: getAppUrl("landing"),
      store: getAppUrl("store"),
      staffSignIn: getAppUrl("admin", "/sign-in"),
      googleSignIn: googleSignInEnabled(),
    },
  };
}
