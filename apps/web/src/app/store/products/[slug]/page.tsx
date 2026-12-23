import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KitchenMenu } from "@/components/kitchen/KitchenMenu";
import { productMetadata } from "@/lib/catalogue/metadata";
import { isSlug } from "@/lib/catalogue/paths";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productMetadata("store", (await params).slug);
}

// A product link opens the shop with that product open, like the Kitchen's dishes.
export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  return <KitchenMenu division="store" openSlug={slug} />;
}
