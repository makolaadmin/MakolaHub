import type { DivisionCode } from "@/lib/catalogue/paths";

/** What api.pickup_times says about one outlet. */
export interface PickupTimes {
  readonly timezone: string;
  readonly asap: boolean;
  readonly paused: boolean;
  readonly prepMinutesMin: number;
  readonly prepMinutesMax: number;
  readonly slots: readonly string[];
}

/** One pickup for the whole order (ADR-083). */
export interface JointPickup extends PickupTimes {
  /** The divisions that cannot start now, so the order needs a pickup time. */
  readonly closed: readonly DivisionCode[];
}

/**
 * The pickup choices of an order with parts from one or more divisions: the customer
 * comes once, when the last part is ready. ASAP needs every part to be able to start
 * now; a time must suit every part. The database checks each part again.
 */
export function jointPickup(
  parts: readonly { readonly division: DivisionCode; readonly times: PickupTimes }[],
): JointPickup | null {
  const [first, ...others] = parts;
  if (!first) return null;
  const all = parts.map((p) => p.times);
  const shared = others.map((p) => new Set(p.times.slots));
  return {
    timezone: first.times.timezone,
    asap: all.every((t) => t.asap),
    paused: all.some((t) => t.paused),
    prepMinutesMin: Math.max(...all.map((t) => t.prepMinutesMin)),
    prepMinutesMax: Math.max(...all.map((t) => t.prepMinutesMax)),
    slots: first.times.slots.filter((slot) => shared.every((slots) => slots.has(slot))),
    closed: parts.filter((p) => !p.times.asap).map((p) => p.division),
  };
}
