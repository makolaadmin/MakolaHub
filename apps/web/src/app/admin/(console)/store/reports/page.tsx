import type { Metadata } from "next";
import { ReportsPage } from "../../_division/reports";

export const metadata: Metadata = { title: "Reports · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/store/reports">) {
  return ReportsPage({ division: "store", searchParams });
}
