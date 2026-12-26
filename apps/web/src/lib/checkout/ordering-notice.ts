import type { PickupTimes } from "./pickup";

/**
 * What the Kitchen's and the Store's pages say when online orders cannot be placed for now
 * (FR-C-04, MAK-030), from api.pickup_times, so customers learn it before they fill a cart.
 * Null when an order can be placed for as soon as possible. The database still decides at checkout.
 */
export function orderingNotice(times: PickupTimes | null, now: Date = new Date()): string | null {
  if (!times) return "Online ordering is closed right now. You can still order at the counter.";
  // While paused, the database refuses every online order, for later too.
  if (times.paused) return "Online ordering is paused right now. You can still order at the counter or call us.";
  if (times.asap) return null;
  const first = times.slots[0];
  if (!first) return "There are no online pickup times in the next few days. You can still order at the counter.";
  return `We're not taking orders for right now. You can order ahead for pickup from ${whenLabel(new Date(first), now, times.timezone)}.`;
}

/** "today at 5:00 PM", "tomorrow at 10:00 AM" or "Saturday at 10:00 AM", in the shop's time zone. */
export function whenLabel(at: Date, now: Date, timeZone: string): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (day(at) === day(now)) return `today at ${time}`;
  if (day(at) === day(tomorrow)) return `tomorrow at ${time}`;
  return `${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(at)} at ${time}`;
}
