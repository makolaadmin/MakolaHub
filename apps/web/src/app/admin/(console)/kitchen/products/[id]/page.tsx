import type { Metadata } from "next";
import { EditProductPage } from "../../../_division/product-edit";

export const metadata: Metadata = { title: "Product · Makola Admin" };

export default function Page({ params }: PageProps<"/admin/kitchen/products/[id]">) {
  return EditProductPage({ division: "kitchen", params });
}
