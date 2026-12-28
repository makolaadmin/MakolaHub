import { readablePhone, toE164 } from "./cart";
import type { PosCustomer } from "./types";

/**
 * Finding a saved customer at the till (ADR-151): what the cashier's words are, when they are
 * enough to search with, and how much of a customer the list shows.
 */

export type Typed = "name" | "phone" | "email";

/** What the search box holds: an @ makes an email, digits alone a phone number, the rest a name. */
export function typedAs(text: string): Typed {
  if (text.includes("@")) return "email";
  return /\d/.test(text) && /^[\d\s()+.-]+$/.test(text) ? "phone" : "name";
}

/**
 * What to search with, or "" while it is too little: three letters, or four digits, which are the
 * end of a number ("the last four"). The database applies its own limits again.
 */
export function searchFor(text: string): string {
  const query = text.trim();
  if (typedAs(query) === "phone") {
    const digits = query.replace(/\D/g, "");
    return digits.length >= 4 ? digits : "";
  }
  return query.length >= 3 ? query : "";
}

/** An email address that is whole, as the database checks it. */
export const isEmail = (text: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text.trim());

/** The one customer a whole number or a whole email belongs to; null while more than one has it. */
export function exactMatch(text: string, customers: readonly PosCustomer[]): PosCustomer | null {
  const phone = typedAs(text) === "phone" ? toE164(text) : null;
  const email = isEmail(text) ? text.trim().toLowerCase() : null;
  const same = customers.filter(
    (c) => (phone !== null && c.phone === phone) || (email !== null && c.email?.toLowerCase() === email),
  );
  return same.length === 1 && !same[0]!.blocked ? same[0]! : null;
}

/** "(713) •••-0142": enough to ask "ending in 0142?", not enough to copy from the screen. */
export function partPhone(phone: string): string {
  const us = /^\((\d{3})\) \d{3}-(\d{4})$/.exec(readablePhone(phone));
  return us ? `(${us[1]}) •••-${us[2]}` : `••• ${phone.slice(-4)}`;
}

/** "ef•••@gmail.com" */
export function partEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return `${email.slice(0, Math.min(2, Math.max(1, at - 1)))}•••${email.slice(at)}`;
}

/** Beside the name in the list: what tells two people of one name apart. */
export function partContact(customer: PosCustomer): string {
  if (customer.email && (customer.found_by === "email" || !customer.phone)) return partEmail(customer.email);
  return customer.phone ? partPhone(customer.phone) : "";
}
