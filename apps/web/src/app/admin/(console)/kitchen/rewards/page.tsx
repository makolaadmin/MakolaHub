import { permanentRedirect } from "next/navigation";

/** Rewards are one programme for the whole business now (ADR-135): its page is /rewards. */
export default function KitchenRewardsPage(): never {
  permanentRedirect("/rewards");
}
