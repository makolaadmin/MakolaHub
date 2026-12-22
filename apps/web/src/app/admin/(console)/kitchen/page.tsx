import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth/staff";

/** Workspace admin.kitchen (SECURITY §12.2). Products is the first shipped module (M2.2). */
export default async function Page() {
  await requireWorkspace("admin.kitchen");
  redirect("/kitchen/products");
}
