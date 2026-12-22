import { redirect } from "next/navigation";

/** Groceries is not open yet: product links lead to its Coming soon page. */
export default function ProductPage() {
  redirect("/");
}
