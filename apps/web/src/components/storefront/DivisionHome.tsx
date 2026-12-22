import { listCategories, listDivisionCatalogue } from "@/lib/catalogue/catalogue";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { ProductCard } from "./ProductCard";
import { StorefrontShell } from "./StorefrontShell";
import styles from "./storefront.module.css";

const COPY: Record<DivisionCode, { title: string; body: string }> = {
  kitchen: {
    title: "Made fresh daily",
    body: "West African dishes from the Makola Kitchen.",
  },
  store: {
    title: "African groceries, all in one place",
    body: "Pantry staples, snacks and fresh meat.",
  },
};

/** The menu (Kitchen) or shop (Store) home: every item sold online, grouped by category. */
export async function DivisionHome({ division }: { division: DivisionCode }) {
  // The page must render even if the catalogue cannot be read (it is also
  // prerendered at build time); it then says nothing is available yet.
  const [items, categories] = await Promise.all([listDivisionCatalogue(division), listCategories(division)]).catch(
    (error: unknown) => {
      console.error(`${division}: catalogue unavailable`, error);
      return [[], []] as const;
    },
  );
  const sections = categories
    .map((category) => ({ ...category, items: items.filter((i) => i.categoryIds.includes(category.id)) }))
    .filter((s) => s.items.length > 0);
  const uncategorised = items.filter((i) => !categories.some((c) => i.categoryIds.includes(c.id)));
  return (
    <StorefrontShell division={division} current="home">
      <section className={styles.banner}>
        <h1>{COPY[division].title}</h1>
        <p>{COPY[division].body}</p>
      </section>
      {items.length === 0 ? (
        <p className={styles.empty}>Nothing is available online right now. Please check back soon.</p>
      ) : (
        <>
          {sections.length > 1 && (
            <ul className={styles.chips} aria-label="Categories">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.slug}`}>{s.name}</a>
                </li>
              ))}
            </ul>
          )}
          {sections.map((s) => (
            <section key={s.id} id={s.slug} className={styles.section} aria-labelledby={`h-${s.slug}`}>
              <h2 id={`h-${s.slug}`}>{s.name}</h2>
              <div className={styles.grid}>
                {s.items.map((item) => (
                  <ProductCard key={item.offeringId} item={item} />
                ))}
              </div>
            </section>
          ))}
          {uncategorised.length > 0 && (
            <section className={styles.section} aria-labelledby="h-more">
              <h2 id="h-more">More</h2>
              <div className={styles.grid}>
                {uncategorised.map((item) => (
                  <ProductCard key={item.offeringId} item={item} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </StorefrontShell>
  );
}
