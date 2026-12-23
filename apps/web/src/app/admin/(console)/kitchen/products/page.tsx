import type { Metadata } from "next";
import { ProductsPage } from "../../_division/products";

export const metadata: Metadata = { title: "Products · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/kitchen/products">) {
  return ProductsPage({ division: "kitchen", searchParams });
}
