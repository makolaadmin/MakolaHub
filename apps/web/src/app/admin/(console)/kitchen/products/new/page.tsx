import type { Metadata } from "next";
import { NewProductPage } from "../../../_division/product-new";

export const metadata: Metadata = { title: "New product · Makola Admin" };

export default function Page() {
  return NewProductPage({ division: "kitchen" });
}
