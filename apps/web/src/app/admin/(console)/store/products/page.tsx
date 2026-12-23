import type { Metadata } from "next";
import { ProductsPage } from "../../_division/products";

export const metadata: Metadata = { title: "Products · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/store/products">) {
  return ProductsPage({ division: "store", searchParams });
}
