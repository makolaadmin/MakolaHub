import "server-only";
import type { Metadata } from "next";
import { getProduct } from "./catalogue";
import { DIVISION_LABEL, isSlug, type DivisionCode } from "./paths";

/** Title, description and share picture of a product link on its division's site. */
export async function productMetadata(division: DivisionCode, slug: string): Promise<Metadata> {
  const product = isSlug(slug) ? await getProduct(division, slug) : null;
  if (!product) return { title: DIVISION_LABEL[division] };
  const { name, description, imageUrl } = product.item;
  return {
    title: `${name} | ${DIVISION_LABEL[division]}`,
    description: description ?? undefined,
    openGraph: { title: name, description: description ?? undefined, images: imageUrl ? [imageUrl] : undefined },
  };
}
