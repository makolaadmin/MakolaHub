import type { Metadata } from "next";
import { CategoriesPage } from "../../_division/categories";

export const metadata: Metadata = { title: "Categories · Makola Admin" };

export default function Page() {
  return CategoriesPage({ division: "kitchen" });
}
