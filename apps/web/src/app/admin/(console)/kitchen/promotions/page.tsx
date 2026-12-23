import type { Metadata } from "next";
import { PromotionsPage } from "../../_division/promotions";

export const metadata: Metadata = { title: "Promotions · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/kitchen/promotions">) {
  return PromotionsPage({ division: "kitchen", searchParams });
}
