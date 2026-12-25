import type { DivisionCode } from "@makola/config";
import { displayPhone } from "../admin/customers";
import { joined, minutesOf, together, weekRows, type HoursRow, type OpenRange, type Schedule } from "./hours";

/**
 * The shop as customers see it (ADR-107): phone, address and hours, all kept in Admin
 * (Settings and Opening hours). Nothing on a customer page writes them out by hand.
 */
export interface Shop {
  /** Null when Admin has no phone number: the pages then show none. */
  readonly phone: { readonly display: string; readonly href: string } | null;
  /** "9051 West Bellfort Ave" and "Houston, TX 77031". */
  readonly addressLines: readonly [string, string];
  readonly mapsHref: string;
  /** The map in the address window (LocationMap): no key needed; it pins the address. */
  readonly mapEmbedHref: string;
  readonly directionsHref: string;
  readonly hours: Readonly<Partial<Record<DivisionCode, Schedule>>>;
}

interface HoursRowData {
  readonly weekday: number;
  readonly opens_at: string;
  readonly closes_at: string;
}

/** The location with its outlets' hours, as `shop-server.ts` reads it. */
export interface ShopRow {
  readonly phone_e164: string | null;
  readonly address_line1: string;
  readonly address_line2: string | null;
  readonly city: string;
  readonly region: string;
  readonly postal_code: string;
  readonly timezone: string;
  readonly outlets: readonly {
    readonly division: DivisionCode;
    readonly hours: readonly HoursRowData[];
    readonly special: readonly {
      readonly date: string;
      readonly is_closed: boolean;
      readonly opens_at: string | null;
      readonly closes_at: string | null;
    }[];
  }[];
}

const range = (r: { opens_at: string; closes_at: string }): OpenRange => ({
  open: minutesOf(r.opens_at),
  close: minutesOf(r.closes_at),
});

function schedule(timeZone: string, outlet: ShopRow["outlets"][number]): Schedule {
  const special: Record<string, OpenRange[]> = {};
  for (const s of outlet.special) {
    const day = (special[s.date] ??= []);
    if (!s.is_closed && s.opens_at && s.closes_at) day.push(range({ opens_at: s.opens_at, closes_at: s.closes_at }));
  }
  return {
    timeZone,
    week: [0, 1, 2, 3, 4, 5, 6].map((d) => joined(outlet.hours.filter((h) => h.weekday === d).map(range))),
    special: Object.fromEntries(Object.entries(special).map(([date, ranges]) => [date, joined(ranges)])),
  };
}

export function toShop(row: ShopRow): Shop {
  const street = [row.address_line1, row.address_line2].filter(Boolean).join(", ");
  const place = `${row.city}, ${row.region} ${row.postal_code}`;
  const plus = (text: string) => encodeURIComponent(text).replace(/%20/g, "+").replace(/%2C/g, ",");
  const address = plus(`${row.address_line1} ${row.city} ${row.region} ${row.postal_code}`);
  return {
    phone: row.phone_e164 ? { display: displayPhone(row.phone_e164), href: `tel:${row.phone_e164}` } : null,
    addressLines: [street, place],
    mapsHref: `https://www.google.com/maps/search/?api=1&query=${address}`,
    mapEmbedHref: `https://www.google.com/maps?q=${plus(`${row.address_line1}, ${place}`)}&z=16&output=embed`,
    directionsHref: `https://www.google.com/maps/dir/?api=1&destination=${address}`,
    hours: Object.fromEntries(row.outlets.map((o) => [o.division, schedule(row.timezone, o)])),
  };
}

/** One division's hours on its own site; on the main site, open when either is. */
export function shopSchedule(shop: Shop, division?: DivisionCode): Schedule {
  const own = division && shop.hours[division];
  return own ?? together([shop.hours.kitchen, shop.hours.store].filter((s) => s !== undefined));
}

/** The hours to print: one list, or one per division when the two differ. */
export function shopHours(
  shop: Shop,
  division?: DivisionCode,
  dash?: string,
): { readonly name: string | null; readonly rows: readonly HoursRow[] }[] {
  const { kitchen, store } = shop.hours;
  if (!division && kitchen && store && JSON.stringify(kitchen.week) !== JSON.stringify(store.week)) {
    return [
      { name: "Kitchen", rows: weekRows(kitchen, dash) },
      { name: "Store", rows: weekRows(store, dash) },
    ];
  }
  return [{ name: null, rows: weekRows(shopSchedule(shop, division), dash) }];
}

const DAY = { opens_at: "09:00", closes_at: "21:00" };
const WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, ...DAY, ...(weekday ? {} : { opens_at: "11:00" }) }));

/**
 * Shown only while the database cannot be read (shop-server.ts), so the page still
 * renders: the details the business opened with. Change them in Admin, not here.
 */
export const FALLBACK_SHOP: Shop = toShop({
  phone_e164: "+17139954343",
  address_line1: "9051 West Bellfort Ave",
  address_line2: null,
  city: "Houston",
  region: "TX",
  postal_code: "77031",
  timezone: "America/Chicago",
  outlets: [
    { division: "kitchen", hours: WEEK, special: [] },
    { division: "store", hours: WEEK, special: [] },
  ],
});
