import { Clock } from "lucide-react";
import { isAppLive } from "@makola/config";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { pickupTimes } from "@/lib/checkout/checkout";
import { orderingNotice } from "@/lib/checkout/ordering-notice";
import styles from "./ordering-notice.module.css";

/**
 * Under the header of the Kitchen's and the Store's pages: says when online orders cannot be
 * placed for now (paused, past the cutoff, no times), from api.pickup_times (FR-C-04, MAK-030).
 * Nothing while an order can be placed for as soon as possible, or before the site is live.
 */
export async function OrderingNotice({ division }: { division: DivisionCode }) {
  if (!isAppLive(division)) return null;
  const text = orderingNotice(await pickupTimes(division));
  if (!text) return null;
  return (
    <div className={styles.notice} role="status" data-testid="ordering-notice">
      <p className={styles.inner}>
        <Clock aria-hidden="true" />
        {text}
      </p>
    </div>
  );
}
