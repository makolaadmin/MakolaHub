import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KitchenMenu } from "@/components/kitchen/KitchenMenu";
import { productMetadata } from "@/components/storefront/ProductDetail";
import { isSlug } from "@/lib/catalogue/paths";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productMetadata("kitchen", (await params).slug);
}

// A product link opens the menu with that item's options dialog open.
export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  return <KitchenMenu openSlug={slug} />;
}
