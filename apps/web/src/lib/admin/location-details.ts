/**
 * Business details (ADR-075): the location's phone, email, address and time zone, in
 * Admin → Settings (ADR-107). Pure helpers; the database checks everything again.
 */
import { isEmail, normalizePhone } from "@/lib/checkout/contact";
import { displayPhone } from "./customers";

export interface LocationDetails {
  readonly location_id: string;
  readonly name: string;
  readonly phone_e164: string | null;
  readonly contact_email: string | null;
  readonly address_line1: string;
  readonly address_line2: string | null;
  readonly city: string;
  readonly region: string;
  readonly postal_code: string;
  readonly country: string;
  readonly timezone: string;
  readonly currency: string;
  readonly time_zones: readonly string[];
  readonly can_edit: boolean;
}

export interface DetailsForm {
  phone: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  zip: string;
  timezone: string;
}

export interface DetailsPayload {
  readonly phone_e164: string | null;
  readonly contact_email: string | null;
  readonly address_line1: string;
  readonly address_line2: string | null;
  readonly city: string;
  readonly region: string;
  readonly postal_code: string;
  readonly timezone: string;
}

const ZONE_NAMES: Record<string, string> = {
  "America/New_York": "Eastern",
  "America/Chicago": "Central",
  "America/Denver": "Mountain",
  "America/Phoenix": "Arizona",
  "America/Los_Angeles": "Pacific",
  "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawaii",
};

/** "America/Chicago" → "Central (Chicago)". */
export function zoneLabel(zone: string): string {
  const city = zone.split("/").pop()!.replace(/_/g, " ");
  const name = ZONE_NAMES[zone];
  return name ? `${name} (${city})` : zone;
}

/** "USD" → "US dollar (USD)". */
export function currencyLabel(code: string): string {
  return code === "USD" ? "US dollar (USD)" : code;
}

export function detailsForm(d: LocationDetails): DetailsForm {
  return {
    phone: displayPhone(d.phone_e164),
    email: d.contact_email ?? "",
    line1: d.address_line1,
    line2: d.address_line2 ?? "",
    city: d.city,
    state: d.region,
    zip: d.postal_code,
    timezone: d.timezone,
  };
}

/** The form as the database takes it, or the first problem to fix. */
export function detailsPayload(
  f: DetailsForm,
  zones: readonly string[],
): { payload: DetailsPayload } | { problem: string; field: keyof DetailsForm } {
  const phone = f.phone.trim();
  const phoneE164 = phone ? normalizePhone(phone) : null;
  if (phone && !phoneE164) return { problem: "Enter a valid phone number.", field: "phone" };
  const email = f.email.trim().toLowerCase();
  if (email && !isEmail(email)) return { problem: "Enter a valid email address.", field: "email" };
  if (!f.line1.trim()) return { problem: "Enter the street address.", field: "line1" };
  if (!f.city.trim()) return { problem: "Enter the city.", field: "city" };
  const state = f.state.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) return { problem: "Enter the state as two letters, for example TX.", field: "state" };
  const zip = f.zip.trim();
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { problem: "Enter a 5-digit ZIP code.", field: "zip" };
  if (!zones.includes(f.timezone)) return { problem: "Choose a time zone.", field: "timezone" };
  return {
    payload: {
      phone_e164: phoneE164,
      contact_email: email || null,
      address_line1: f.line1.trim(),
      address_line2: f.line2.trim() || null,
      city: f.city.trim(),
      region: state,
      postal_code: zip,
      timezone: f.timezone,
    },
  };
}
