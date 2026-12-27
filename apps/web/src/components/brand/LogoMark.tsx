/**
 * The Makola logo beside the name in every header and card (UI_UX §5.2). `className`
 * gives its size and corners. Decorative: the name next to it is the accessible name.
 * A plain image, so the error and not-found pages need nothing else to show it.
 */
export function LogoMark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src="/media/brand/logo-mark.png" alt="" width={46} height={46} />;
}
