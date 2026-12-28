import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { productMetadata } from "@/lib/catalogue/metadata";
import { groceryPairs } from "@/lib/catalogue/pairs";
import { isSlug } from "@/lib/catalogue/paths";
import { homeCategory, inCategory, loadStore } from "@/components/store/load";
import { ProductView } from "@/components/store/ProductView";
import { Shelf } from "@/components/store/Shelf";
import { StoreFrame } from "@/components/store/StoreFrame";
import { Breadcrumbs, ProductBody } from "@/components/store/StorePage";

type Props = { params: Promise<{ slug: string }> };

/** More from the product's category under it. */
const MORE = 5;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productMetadata("store", (await params).slug);
}

/** A grocery's own page (ADR-101): photos, the buy card, and more from its category. */
export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  const { items, categories, brands } = await loadStore();
  const item = items.find((i) => i.slug === slug);
  if (!item) notFound();
  const category = homeCategory(item, categories);
  const brand = brands.find((b) => b.name === item.brand);
  const more = (category ? inCategory(items, category.id) : items)
    .filter((i) => i.offeringId !== item.offeringId)
    .slice(0, MORE);
  return (
    <StoreFrame>
      <ProductBody>
        <Breadcrumbs
          trail={[
            category ? { href: `/category/${category.slug}`, label: category.name } : { href: "/shop", label: "Shop" },
            { label: item.name },
          ]}
        />
        <ProductView
          item={item}
          brandHref={brand ? `/brand/${brand.slug}` : null}
          pairs={groceryPairs(item, items, categories, more)}
        />
        {more.length > 0 ? (
          <Shelf
            title={category ? `More from ${category.name}` : "More groceries"}
            href={category ? `/category/${category.slug}` : "/shop"}
            items={more}
          />
        ) : null}
      </ProductBody>
    </StoreFrame>
  );
}
