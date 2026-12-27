/** Barcodes as packs carry them and as scanners send them (ADR-152). Shared by the till and Admin. */

/** Digits only, from the six a scanner may send for a short UPC to the 14 of a case. */
export const isBarcode = (text: string) => /^\d{6,14}$/.test(text.trim());

/** Without its leading zeros: a 12-digit UPC and the same code with 13 digits are one. */
const bare = (code: string) => code.replace(/^0+/, "");

/**
 * Whether a product code (a SKU or PLU) is the one typed: capitals do not matter, and neither do the
 * zeros before a number, so 04235 is 4235.
 */
export function sameCode(code: string | null | undefined, typed: string): boolean {
  const plain = (text: string) => (/^\d+$/.test(text) ? bare(text) || "0" : text.toLowerCase());
  return Boolean(code && typed.trim()) && plain(code!.trim()) === plain(typed.trim());
}

/** The last digit of a barcode, worked out from the digits before it. */
function checkDigit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) sum += Number(body[body.length - 1 - i]) * (i % 2 ? 1 : 3);
  return String((10 - (sum % 10)) % 10);
}

/** A whole code as printed on a pack: 8, 12, 13 or 14 digits, the last one right. */
export const isWholeBarcode = (code: string) =>
  /^(\d{8}|\d{12,14})$/.test(code) && checkDigit(code.slice(0, -1)) === code.at(-1);

/**
 * The 12-digit code behind the short one on small packs (UPC-E), from its number system (0 or 1) and
 * its six digits. The last of the six says where the zeros were left out.
 */
function longForm(system: string, six: string): string {
  const last = Number(six[5]);
  const body =
    last <= 2
      ? `${six.slice(0, 2)}${last}0000${six.slice(2, 5)}`
      : last === 3
        ? `${six.slice(0, 3)}00000${six.slice(3, 5)}`
        : last === 4
          ? `${six.slice(0, 4)}00000${six[4]}`
          : `${six.slice(0, 5)}0000${last}`;
  return `${system}${body}${checkDigit(system + body)}`;
}

/** A short UPC written out, when `code` is one whole. */
function fromShort(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const long = longForm(code[0]!, code.slice(1, 7));
  return long.at(-1) === code[7] ? long : null;
}

/** What else a code can stand for: a short UPC, or a code sent without its last digit. */
function otherReadings(code: string): string[] {
  const short = fromShort(code);
  if (short) return [bare(short)];
  if (isWholeBarcode(code)) return [];
  if (code.length === 6) return [bare(longForm("0", code))];
  if (code.length === 7)
    return [`${code}${checkDigit(code)}`, ...(/^[01]/.test(code) ? [longForm(code[0]!, code.slice(1))] : [])].map(bare);
  if (code.length === 11 || code.length === 12) return [bare(code + checkDigit(code))];
  return [];
}

/**
 * The one thing that carries this barcode. The code as it was read comes first; its other readings
 * count only when they point to one thing, so a scan is never a guess.
 */
export function byBarcode<T>(things: readonly T[], barcode: (thing: T) => string | null, scanned: string): T | null {
  const code = scanned.trim();
  const wanted = bare(code);
  if (!wanted || !/^\d+$/.test(code)) return null;
  const same = things.find((thing) => bare(barcode(thing) ?? "") === wanted);
  if (same) return same;
  const readings = [wanted, ...otherReadings(code)];
  const found = things.filter((thing) => {
    const own = barcode(thing);
    if (!own) return false;
    const short = fromShort(own);
    return readings.includes(bare(own)) || (short !== null && readings.includes(bare(short)));
  });
  return found.length === 1 ? found[0]! : null;
}
