import { isWholeBarcode } from "./barcode";

/**
 * Tells a scanner from a hand (ADR-152). A scanner is a keyboard that types a whole code faster than
 * anyone can, so the keys' own times are enough: no driver and nothing to set up. Times are those of
 * the key events, which stay right when the page is busy.
 */

/** Keys further apart than this are not one code. */
export const LONGEST_GAP_MS = 100;
/** Eight digits or more at this pace on average: a slow wireless scanner, and no hand keeps it up. */
const SCANNER_MS = 75;
/** Six or seven digits could be a quick hand on the number keys, so they must come faster. */
const SHORT_SCANNER_MS = 35;
/** Silence that ends a code when the scanner sends nothing after it. */
export const SILENCE_MS = 150;

/** So many digits, so far apart on average (ms), come from a scanner. */
export const isScanPace = (digits: number, pace: number) =>
  digits >= 6 && pace <= (digits < 8 ? SHORT_SCANNER_MS : SCANNER_MS);

export class ScanReader {
  #digits = "";
  /** Something that is no digit came in the same rush: a word, not a code. */
  #other = false;
  #first = 0;
  #last = -Infinity;
  #ended = -Infinity;

  /** One typed key. True when it starts afresh: what the field held before it is worth keeping. */
  key(char: string, at: number): boolean {
    const fresh = at - this.#last > LONGEST_GAP_MS;
    if (fresh) {
      this.#digits = "";
      this.#other = false;
      this.#first = at;
    }
    if (/^\d$/.test(char)) this.#digits += char;
    else this.#other = true;
    this.#last = at;
    return fresh;
  }

  /** Enter or Tab: the code it ends, or null when a hand pressed it. */
  end(at: number): string | null {
    const code = at - this.#last <= SILENCE_MS ? this.#read() : null;
    this.reset();
    if (code) this.#ended = at;
    return code;
  }

  /**
   * No more keys for a while. Without Enter or Tab only a whole barcode counts, its last digit
   * right: a phone number filled in by a program is left alone.
   */
  silence(): string | null {
    const code = this.#read();
    const last = this.#last;
    this.reset();
    if (!code || !isWholeBarcode(code)) return null;
    this.#ended = last + SILENCE_MS;
    return code;
  }

  /** The key belongs to the scan that just ended: some scanners send Enter twice, or late. */
  trails(at: number): boolean {
    return at - this.#ended <= SILENCE_MS;
  }

  reset() {
    this.#digits = "";
    this.#other = false;
    this.#last = -Infinity;
  }

  #read(): string | null {
    const count = this.#digits.length;
    if (this.#other || count > 14) return null;
    return isScanPace(count, (this.#last - this.#first) / (count - 1)) ? this.#digits : null;
  }
}
