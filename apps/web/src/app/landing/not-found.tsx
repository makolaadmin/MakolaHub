import { NotFound } from "@/components/not-found/NotFound";

/** notFound() on the main site (an order that is not this customer's). */
export default function LandingNotFound() {
  return <NotFound app="landing" />;
}
