import type { ReactNode } from "react";
import { ChevronRight, House } from "lucide-react";
import styles from "./store.module.css";

type SearchParams = Record<string, string | string[] | undefined>;

/** A page's search params as URLSearchParams, for readFilters. */
export function toParams(params: SearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, one);
  }
  return query;
}

/** Home › … › the page. The last crumb is the page itself and is not a link. */
export function Breadcrumbs({ trail }: { trail: readonly { href?: string; label: string }[] }) {
  return (
    <nav className={styles.crumbs} aria-label="Breadcrumb">
      <ol>
        <li>
          <a href="/">
            <House aria-hidden="true" />
            Home
          </a>
        </li>
        {trail.map((crumb) => (
          <li key={crumb.label}>
            <ChevronRight aria-hidden="true" />
            {crumb.href ? <a href={crumb.href}>{crumb.label}</a> : <span aria-current="page">{crumb.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The width and spacing of a Store page under the header. */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className={styles.page}>{children}</div>;
}

/** A product's page: one centred column (photo and buy card, then More from) inside the page. */
export function ProductBody({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <div className={styles.productPage}>{children}</div>
    </div>
  );
}

/** The account pages' column (sign-in, account), inside the Store's frame. */
export function AccountBody({ children }: { children: ReactNode }) {
  return <div className={styles.accountBody}>{children}</div>;
}
