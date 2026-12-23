import {
  Apple,
  Bean,
  Beef,
  CakeSlice,
  ChefHat,
  Coffee,
  Cookie,
  CookingPot,
  Carrot,
  Croissant,
  CupSoda,
  Drumstick,
  EggFried,
  Fish,
  Flame,
  Ham,
  IceCreamCone,
  Leaf,
  Milk,
  Package,
  Pizza,
  Salad,
  Sandwich,
  ShoppingBasket,
  Snowflake,
  Soup,
  SprayCan,
  Star,
  Users,
  Utensils,
  Wheat,
  Wine,
  type LucideIcon,
} from "lucide-react";

/**
 * Category icons by the Lucide name stored on `categories.icon` (UI_UX §5.4). Admin
 * picks from this same list (ADR-068), so every stored name has an icon.
 */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  "cooking-pot": CookingPot,
  bean: Bean,
  drumstick: Drumstick,
  beef: Beef,
  ham: Ham,
  fish: Fish,
  soup: Soup,
  salad: Salad,
  "cup-soda": CupSoda,
  users: Users,
  "egg-fried": EggFried,
  flame: Flame,
  "chef-hat": ChefHat,
  croissant: Croissant,
  sandwich: Sandwich,
  pizza: Pizza,
  wheat: Wheat,
  leaf: Leaf,
  cookie: Cookie,
  "cake-slice": CakeSlice,
  "ice-cream-cone": IceCreamCone,
  coffee: Coffee,
  milk: Milk,
  wine: Wine,
  star: Star,
  utensils: Utensils,
  // Grocery sections (M5.1).
  "shopping-basket": ShoppingBasket,
  apple: Apple,
  carrot: Carrot,
  package: Package,
  snowflake: Snowflake,
  "spray-can": SprayCan,
};

export function CategoryIcon({
  name,
  className,
  division = "kitchen",
}: {
  name: string | null | undefined;
  className?: string;
  /** Picks the icon of a category without one. */
  division?: "kitchen" | "store";
}) {
  const Icon = (name && CATEGORY_ICONS[name]) || (division === "store" ? ShoppingBasket : Utensils);
  return <Icon className={className} aria-hidden="true" />;
}
