import type { Metadata } from "next";
import { AllGroceries } from "@/components/store/AllGroceries";

export const metadata: Metadata = { title: "All groceries | Makola Store" };

/** Every grocery sold online (ADR-101), the same as the Store's main page (ADR-104 §4). */
export default async function ShopPage({ searchParams }: PageProps<"/store/shop">) {
  return <AllGroceries searchParams={await searchParams} />;
}
