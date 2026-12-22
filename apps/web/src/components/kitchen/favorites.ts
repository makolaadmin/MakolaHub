// Saved dishes on this device (ADR-049 §7). Only offering ids are stored, never
// prices or anything about the customer. Moves to the customer account (a
// `customer_favorites` table with RLS) when the account area gets Favorites.

const KEY = "makola:kitchen-favorites";
const EMPTY: readonly string[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: readonly string[] = EMPTY;

function read(): readonly string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY; // storage blocked: favorites just don't persist
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cached = Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(0, 200) : EMPTY;
  } catch {
    cached = EMPTY;
  }
  return cached;
}

export const favoritesSnapshot = read;
export const favoritesServerSnapshot = () => EMPTY;

export function subscribeFavorites(onChange: () => void) {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Adds or removes a dish; returns true when it is now a favorite. */
export function toggleFavorite(offeringId: string): boolean {
  const current = read();
  const on = !current.includes(offeringId);
  const next = on ? [...current, offeringId] : current.filter((id) => id !== offeringId);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return !on;
  }
  for (const listener of listeners) listener();
  return on;
}
