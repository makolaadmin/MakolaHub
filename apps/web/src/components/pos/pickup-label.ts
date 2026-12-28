const DAY = { weekday: "short", month: "short", day: "numeric" } as const;

export const dayLabel = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, ...DAY }).format(date);

/** "Today, 4:15 PM", "ASAP", or null while no pickup time can be promised. `today` is a dayLabel. */
export function pickupLabel({
  slot,
  asap,
  slots,
  openNow,
  timezone,
  today,
}: {
  readonly slot: string | null;
  readonly asap: boolean;
  readonly slots: readonly string[] | null;
  readonly openNow: boolean;
  readonly timezone: string;
  readonly today: string;
}): string | null {
  if (slot) {
    const at = new Date(slot);
    const day = dayLabel(at, timezone);
    const time = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" }).format(
      at,
    );
    return `${day === today ? "Today" : day}, ${time}`;
  }
  if (slots === null) return "Now";
  return openNow && asap ? "ASAP" : null;
}
