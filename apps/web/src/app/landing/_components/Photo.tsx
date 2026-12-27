import Image from "next/image";
import styles from "../landing.module.css";

/** A photo that fills its frame: one that came with the site through the image optimizer; an uploaded one is already sized. */
export function Photo({
  src,
  alt = "",
  sizes,
  first = false,
}: {
  src: string;
  alt?: string;
  sizes: string;
  /** The largest paint of the page. */
  first?: boolean;
}) {
  const priority = first ? ({ preload: true, fetchPriority: "high" } as const) : {};
  if (src.startsWith("/")) return <Image src={src} alt={alt} fill sizes={sizes} {...priority} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={styles.photo}
      src={src}
      alt={alt}
      loading={first ? "eager" : "lazy"}
      fetchPriority={first ? "high" : undefined}
    />
  );
}
