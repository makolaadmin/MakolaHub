import {
  Bean,
  Beef,
  CakeSlice,
  ChefHat,
  Coffee,
  Cookie,
  CookingPot,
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
  Pizza,
  Salad,
  Sandwich,
  Soup,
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
};

export function CategoryIcon({ name, className }: { name: string | null | undefined; className?: string }) {
  const Icon = (name && CATEGORY_ICONS[name]) || Utensils;
  return <Icon className={className} aria-hidden="true" />;
}
