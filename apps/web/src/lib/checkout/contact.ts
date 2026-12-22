/**
 * Contact details at checkout (FR-C-16). The order core stores phones in E.164;
 * customers type US numbers any way they like.
 */

/** "(713) 995-4343", "713.995.4343" or "+1 713 995 4343" → "+17139954343"; null if it is not a phone number. */
export function normalizePhone(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
  if (digits.length === 10 && /^[2-9]/.test(digits)) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1") && /^[2-9]/.test(digits.slice(1))) return `+${digits}`;
  return null;
}

export function isEmail(input: string): boolean {
  return input.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input);
}
