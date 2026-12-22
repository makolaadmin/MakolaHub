import { NotFound } from "@/components/not-found/NotFound";

/** notFound() inside the kitchen app (an unknown product, dish or id). */
export default function KitchenNotFound() {
  return <NotFound app="kitchen" />;
}
