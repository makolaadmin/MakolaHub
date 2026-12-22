/**
 * The `next` parameter after sign-in (SECURITY §7.4): a relative path on this
 * host, or null. Anything that could leave the host (`//evil`, `/\evil`,
 * `https:`, encoded or control characters that a browser would normalise into
 * one of those) is refused.
 */
export function safeNextPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  // Backslashes, whitespace and control characters: browsers treat "/\x" as "//x"
  // and strip tabs and newlines inside URLs.
  if (/[\\\s\u0000-\u001f\u007f]/.test(raw)) return null;
  // Percent-encoded slashes or backslashes at the start can be decoded by later hops.
  if (/^\/(%2f|%5c)/i.test(raw)) return null;

  const base = "http://next.invalid";
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return null;
  }
  if (url.origin !== base) return null;
  // Dot segments are removed by the parser, so "/.//evil.example" comes out as
  // "//evil.example": check the result too, not only what came in.
  if (url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
