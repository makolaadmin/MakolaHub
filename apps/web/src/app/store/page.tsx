import { KitchenMenu } from "@/components/kitchen/KitchenMenu";

/** The Store's site (M5.2, ADR-084): the Kitchen's frame with the Store's own products. */
export default function Page() {
  return <KitchenMenu division="store" />;
}
