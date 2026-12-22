/**
 * Staff passwords (ADR-073; SECURITY §8). Pure, so the rules are unit-tested.
 */

/** Letters and digits that are not confused when read aloud or copied (no 0/O, 1/l/I). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * A temporary password the admin passes on once: three groups of four from a
 * 56-character alphabet (about 70 bits), e.g. "k7Pq-3xMa-Wd9e".
 */
export function temporaryPassword(
  random: (bytes: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b),
): string {
  const chars: string[] = [];
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % ALPHABET.length);
  while (chars.length < 12) {
    for (const byte of random(new Uint8Array(24))) {
      if (byte < limit && chars.length < 12) chars.push(ALPHABET[byte % ALPHABET.length]!);
    }
  }
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join("")).join("-");
}

/** Why a new password is refused, or null. At least 10 characters, not the username. */
export function newPasswordProblem(password: string, confirm: string, username: string): string | null {
  if (password.length < 10) return "Use at least 10 characters.";
  if (password.length > 72) return "Use at most 72 characters.";
  if (password.toLowerCase().includes(username.toLowerCase())) return "Do not use your username in the password.";
  if (/^(.)\1+$/.test(password)) return "Choose a password that is harder to guess.";
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}
