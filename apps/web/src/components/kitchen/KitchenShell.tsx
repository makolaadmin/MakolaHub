import type { ReactNode } from "react";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { loadMenu, menuCategories, shopLinks } from "./KitchenMenu";
import { KitchenFrame } from "./KitchenFrame";
import type { KitchenSelection } from "./KitchenSidebar";

/** Server side of the Kitchen and Store frame: the sidebar's categories and the shortcut links. */
export async function KitchenShell({
  division = "kitchen",
  selected,
  children,
  panel,
  aside,
}: {
  division?: DivisionCode;
  selected: KitchenSelection;
  children: ReactNode;
  panel?: "storefront" | "register";
  /** false leaves the Order Cart column out (order pages, like checkout). */
  aside?: false;
}) {
  return (
    <KitchenFrame {...await kitchenFrameProps(division)} selected={selected} panel={panel} aside={aside}>
      {children}
    </KitchenFrame>
  );
}

/** The frame's data, for client pages that render KitchenFrame themselves (checkout). */
export async function kitchenFrameProps(division: DivisionCode = "kitchen") {
  const { items, categories } = await loadMenu(division);
  return {
    categories: menuCategories(items, categories),
    links: shopLinks(division),
  };
}
