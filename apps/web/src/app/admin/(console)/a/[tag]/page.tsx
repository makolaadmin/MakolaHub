import { notFound, redirect } from "next/navigation";
import { tagFromPath } from "@/lib/admin/asset-checks";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * A label's address (ADR-128): `/a/A-0042` opens that asset. Any phone's camera can follow
 * it; signing in comes first, and the database answers only for an asset the person may see.
 */
export default async function LabelLink({ params }: { params: Promise<{ tag: string }> }) {
  const tag = tagFromPath((await params).tag);
  if (!tag) notFound();
  const { context } = await requireWorkspace("admin.assets");
  const { data, error } = await context.client.rpc("find_asset", { p_code: tag });
  if (error || !data) notFound();
  redirect(`/assets/${(data as { id: string }).id}`);
}
