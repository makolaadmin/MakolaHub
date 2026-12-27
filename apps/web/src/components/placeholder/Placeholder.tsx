import "@makola/ui/tokens/placeholder.css";
import { LogoMark } from "@/components/brand/LogoMark";
import styles from "./placeholder.module.css";

interface Props {
  title: string;
  body: string;
  link?: { href: string; label: string };
  /** Smaller links under the main one (account, staff sign-in). */
  extraLinks?: { href: string; label: string }[];
}

export function Placeholder({ title, body, link, extraLinks }: Props) {
  return (
    <main className={`theme-placeholder ${styles.page}`}>
      <div className={styles.card}>
        <LogoMark className={styles.mark} />
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.body}>{body}</p>
        {link ? (
          <a className={styles.link} href={link.href}>
            {link.label}
          </a>
        ) : null}
        {extraLinks?.length ? (
          <p className={styles.extra}>
            {extraLinks.map((l) => (
              <a key={l.href} className={styles.link} href={l.href}>
                {l.label}
              </a>
            ))}
          </p>
        ) : null}
      </div>
    </main>
  );
}
